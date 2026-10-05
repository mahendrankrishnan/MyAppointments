import { Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface CalendarEventInput {
  title: string;
  description?: string;
  startDate: Date;
  durationMinutes?: number;
}

interface TokenClient {
  requestAccessToken(options?: { prompt?: string }): void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(config: {
            client_id: string;
            scope: string;
            callback: (response: { access_token?: string; error?: string }) => void;
          }): TokenClient;
        };
      };
    };
  }
}

@Injectable({
  providedIn: 'root'
})
export class GoogleCalendarService {
  private readonly templateUrl = 'https://calendar.google.com/calendar/render';
  private readonly calendarApiUrl = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
  private readonly calendarScope = 'https://www.googleapis.com/auth/calendar.events';
  private readonly defaultDurationMinutes = 60;
  private readonly gsiScriptUrl = 'https://accounts.google.com/gsi/client';

  private scriptLoadPromise?: Promise<void>;
  private accessToken: string | null = null;

  isConfigured(): boolean {
    return !!environment.googleClientId;
  }

  buildAddEventUrl(event: CalendarEventInput): string {
    const durationMinutes = event.durationMinutes ?? this.defaultDurationMinutes;
    const endDate = new Date(event.startDate.getTime() + durationMinutes * 60 * 1000);

    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: event.title,
      dates: `${this.formatGoogleDate(event.startDate)}/${this.formatGoogleDate(endDate)}`,
    });

    if (event.description) {
      params.set('details', event.description);
    }

    return `${this.templateUrl}?${params.toString()}`;
  }

  openAddEventUrl(event: CalendarEventInput): void {
    window.open(this.buildAddEventUrl(event), '_blank', 'noopener,noreferrer');
  }

  async createCalendarEvent(event: CalendarEventInput): Promise<string | null> {
    if (!this.isConfigured()) {
      return null;
    }

    try {
      const token = await this.getAccessToken();
      const durationMinutes = event.durationMinutes ?? this.defaultDurationMinutes;
      const endDate = new Date(event.startDate.getTime() + durationMinutes * 60 * 1000);
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

      const response = await fetch(this.calendarApiUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          summary: event.title,
          description: event.description,
          start: {
            dateTime: event.startDate.toISOString(),
            timeZone,
          },
          end: {
            dateTime: endDate.toISOString(),
            timeZone,
          },
        }),
      });

      if (!response.ok) {
        throw new Error(await response.text());
      }

      const data = (await response.json()) as { id?: string };
      return data.id ?? null;
    } catch (error) {
      console.error('Failed to create Google Calendar event:', error);
      return null;
    }
  }

  async deleteCalendarEvent(eventId: string): Promise<void> {
    if (!this.isConfigured()) {
      throw new Error('Google Calendar is not configured.');
    }

    const token = await this.getAccessToken();
    const response = await fetch(`${this.calendarApiUrl}/${encodeURIComponent(eventId)}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (response.status === 404 || response.status === 410) {
      return;
    }

    if (!response.ok) {
      throw new Error(await response.text());
    }
  }

  private async getAccessToken(): Promise<string> {
    await this.ensureScriptLoaded();

    if (!environment.googleClientId) {
      throw new Error('Google Client ID is not configured.');
    }

    if (this.accessToken) {
      return this.accessToken;
    }

    return new Promise<string>((resolve, reject) => {
      const client = window.google!.accounts.oauth2.initTokenClient({
        client_id: environment.googleClientId,
        scope: this.calendarScope,
        callback: (response) => {
          if (response.error || !response.access_token) {
            reject(new Error(response.error || 'Google authorization failed.'));
            return;
          }

          this.accessToken = response.access_token;
          resolve(response.access_token);
        },
      });

      client.requestAccessToken({ prompt: '' });
    });
  }

  private ensureScriptLoaded(): Promise<void> {
    if (window.google?.accounts?.oauth2) {
      return Promise.resolve();
    }

    if (!this.scriptLoadPromise) {
      this.scriptLoadPromise = new Promise<void>((resolve, reject) => {
        const existingScript = document.querySelector(`script[src="${this.gsiScriptUrl}"]`);
        if (existingScript) {
          existingScript.addEventListener('load', () => resolve());
          existingScript.addEventListener('error', () => reject(new Error('Failed to load Google Identity Services.')));
          return;
        }

        const script = document.createElement('script');
        script.src = this.gsiScriptUrl;
        script.async = true;
        script.defer = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('Failed to load Google Identity Services.'));
        document.head.appendChild(script);
      });
    }

    return this.scriptLoadPromise;
  }

  private formatGoogleDate(date: Date): string {
    const pad = (value: number) => value.toString().padStart(2, '0');

    return (
      date.getUTCFullYear().toString() +
      pad(date.getUTCMonth() + 1) +
      pad(date.getUTCDate()) +
      'T' +
      pad(date.getUTCHours()) +
      pad(date.getUTCMinutes()) +
      pad(date.getUTCSeconds()) +
      'Z'
    );
  }
}
