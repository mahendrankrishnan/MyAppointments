import { TestBed } from '@angular/core/testing';
import { GoogleCalendarService } from './google-calendar.service';
import { environment } from '../../environments/environment';

describe('GoogleCalendarService', () => {
  let service: GoogleCalendarService;
  const originalClientId = environment.googleClientId;
  const originalFetch = window.fetch;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [GoogleCalendarService],
    });
    service = TestBed.inject(GoogleCalendarService);
    environment.googleClientId = originalClientId;
  });

  afterEach(() => {
    environment.googleClientId = originalClientId;
    window.fetch = originalFetch;
    delete (window as unknown as { google?: unknown }).google;
  });

  describe('isConfigured', () => {
    it('is false when no client id is set', () => {
      environment.googleClientId = '';
      expect(service.isConfigured()).toBe(false);
    });

    it('is true when a client id is set', () => {
      environment.googleClientId = 'client-id.apps.googleusercontent.com';
      expect(service.isConfigured()).toBe(true);
    });
  });

  describe('buildAddEventUrl', () => {
    it('builds a template URL with encoded event details', () => {
      const url = service.buildAddEventUrl({
        title: 'Team Sync',
        description: 'Weekly',
        startDate: new Date('2026-07-20T10:00:00.000Z'),
      });

      const parsed = new URL(url);
      expect(parsed.origin + parsed.pathname).toBe(
        'https://calendar.google.com/calendar/render'
      );
      expect(parsed.searchParams.get('action')).toBe('TEMPLATE');
      expect(parsed.searchParams.get('text')).toBe('Team Sync');
      expect(parsed.searchParams.get('details')).toBe('Weekly');
      expect(parsed.searchParams.get('dates')).toBe(
        '20260720T100000Z/20260720T110000Z'
      );
    });

    it('honors a custom duration for the end time', () => {
      const url = service.buildAddEventUrl({
        title: 'Long Meeting',
        startDate: new Date('2026-07-20T10:00:00.000Z'),
        durationMinutes: 30,
      });

      const dates = new URL(url).searchParams.get('dates');
      expect(dates).toBe('20260720T100000Z/20260720T103000Z');
    });

    it('omits details when no description is provided', () => {
      const url = service.buildAddEventUrl({
        title: 'No Desc',
        startDate: new Date('2026-07-20T10:00:00.000Z'),
      });

      expect(new URL(url).searchParams.has('details')).toBe(false);
    });
  });

  describe('openAddEventUrl', () => {
    it('opens the built URL in a new tab', () => {
      const openSpy = spyOn(window, 'open').and.returnValue(null);

      service.openAddEventUrl({
        title: 'Team Sync',
        startDate: new Date('2026-07-20T10:00:00.000Z'),
      });

      expect(openSpy).toHaveBeenCalledTimes(1);
      const [calledUrl, target] = openSpy.calls.argsFor(0);
      expect(String(calledUrl)).toContain(
        'https://calendar.google.com/calendar/render'
      );
      expect(target).toBe('_blank');
    });
  });

  describe('createCalendarEvent', () => {
    it('returns null without calling the API when not configured', async () => {
      environment.googleClientId = '';
      const fetchSpy = jasmine.createSpy('fetch');
      window.fetch = fetchSpy as unknown as typeof fetch;

      const result = await service.createCalendarEvent({
        title: 'Team Sync',
        startDate: new Date('2026-07-20T10:00:00.000Z'),
      });

      expect(result).toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('creates the event and returns its id when configured', async () => {
      environment.googleClientId = 'client-id';
      mockGoogleAuth('token-abc');

      const fetchSpy = jasmine.createSpy('fetch').and.returnValue(
        Promise.resolve({
          ok: true,
          json: async () => ({ id: 'event-123' }),
        } as Response)
      );
      window.fetch = fetchSpy as unknown as typeof fetch;

      const result = await service.createCalendarEvent({
        title: 'Team Sync',
        startDate: new Date('2026-07-20T10:00:00.000Z'),
      });

      expect(result).toBe('event-123');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [, options] = fetchSpy.calls.argsFor(0);
      expect(options?.method).toBe('POST');
      expect(
        (options?.headers as Record<string, string>)['Authorization']
      ).toBe('Bearer token-abc');
    });

    it('returns null when the API responds with an error', async () => {
      environment.googleClientId = 'client-id';
      mockGoogleAuth('token-abc');
      spyOn(console, 'error');

      window.fetch = jasmine.createSpy('fetch').and.returnValue(
        Promise.resolve({
          ok: false,
          text: async () => 'boom',
        } as Response)
      ) as unknown as typeof fetch;

      const result = await service.createCalendarEvent({
        title: 'Team Sync',
        startDate: new Date('2026-07-20T10:00:00.000Z'),
      });

      expect(result).toBeNull();
    });
  });

  describe('deleteCalendarEvent', () => {
    it('throws when not configured', async () => {
      environment.googleClientId = '';
      await expectAsync(
        service.deleteCalendarEvent('event-123')
      ).toBeRejectedWithError('Google Calendar is not configured.');
    });

    it('deletes the event via the API when configured', async () => {
      environment.googleClientId = 'client-id';
      mockGoogleAuth('token-abc');

      const fetchSpy = jasmine
        .createSpy('fetch')
        .and.returnValue(Promise.resolve({ ok: true, status: 204 } as Response));
      window.fetch = fetchSpy as unknown as typeof fetch;

      await service.deleteCalendarEvent('event-123');

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [calledUrl, options] = fetchSpy.calls.argsFor(0);
      expect(String(calledUrl)).toContain('event-123');
      expect(options?.method).toBe('DELETE');
    });

    it('treats a 404 as already deleted', async () => {
      environment.googleClientId = 'client-id';
      mockGoogleAuth('token-abc');

      window.fetch = jasmine
        .createSpy('fetch')
        .and.returnValue(
          Promise.resolve({ ok: false, status: 404 } as Response)
        ) as unknown as typeof fetch;

      await expectAsync(
        service.deleteCalendarEvent('missing')
      ).toBeResolved();
    });
  });

  function mockGoogleAuth(accessToken: string): void {
    (window as unknown as { google: unknown }).google = {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            callback: (response: { access_token?: string; error?: string }) => void;
          }) => ({
            requestAccessToken: () =>
              config.callback({ access_token: accessToken }),
          }),
        },
      },
    };
  }
});
