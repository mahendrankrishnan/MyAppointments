import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AppointmentListComponent } from './appointment-list.component';
import { AppointmentService } from '../services/appointment.service';
import { GoogleCalendarService } from '../services/google-calendar.service';
import { Appointment } from '../models/appointment.model';

describe('AppointmentListComponent', () => {
  let component: AppointmentListComponent;
  let router: Router;
  let appointmentService: jasmine.SpyObj<AppointmentService>;
  let googleCalendarService: jasmine.SpyObj<GoogleCalendarService>;

  const past: Appointment = {
    id: 1,
    title: 'Past',
    appointmentDate: '2020-01-01T10:00:00.000Z',
    createdAt: '',
    updatedAt: '',
  };
  const future: Appointment = {
    id: 2,
    title: 'Future',
    appointmentDate: '2999-01-01T10:00:00.000Z',
    createdAt: '',
    updatedAt: '',
  };

  beforeEach(async () => {
    appointmentService = jasmine.createSpyObj<AppointmentService>(
      'AppointmentService',
      ['getAppointments', 'deleteAppointment']
    );
    googleCalendarService = jasmine.createSpyObj<GoogleCalendarService>(
      'GoogleCalendarService',
      ['isConfigured', 'deleteCalendarEvent']
    );

    googleCalendarService.isConfigured.and.returnValue(false);
    appointmentService.getAppointments.and.returnValue(of([past, future]));
    appointmentService.deleteAppointment.and.returnValue(of(undefined));

    await TestBed.configureTestingModule({
      imports: [AppointmentListComponent],
      providers: [
        { provide: AppointmentService, useValue: appointmentService },
        { provide: GoogleCalendarService, useValue: googleCalendarService },
        provideRouter([]),
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));

    component = TestBed.createComponent(AppointmentListComponent).componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('loads appointments on init and shows only future ones by default', () => {
    component.ngOnInit();

    expect(appointmentService.getAppointments).toHaveBeenCalledTimes(1);
    expect(component.appointments().length).toBe(2);
    expect(component.filteredAppointments()).toEqual([future]);
    expect(component.loading()).toBe(false);
  });

  it('shows past appointments when toggled on', () => {
    component.ngOnInit();

    component.togglePastAppointments();

    expect(component.showPastAppointments()).toBe(true);
    expect(component.filteredAppointments().length).toBe(2);
  });

  it('stops loading and alerts on load error', () => {
    appointmentService.getAppointments.and.returnValue(
      throwError(() => new Error('network'))
    );
    const alertSpy = spyOn(window, 'alert');
    spyOn(console, 'error');

    component.loadAppointments();

    expect(component.loading()).toBe(false);
    expect(alertSpy).toHaveBeenCalled();
  });

  it('identifies past vs future appointments', () => {
    expect(component.isPastAppointment(past)).toBe(true);
    expect(component.isPastAppointment(future)).toBe(false);
  });

  it('navigates to the edit route', () => {
    component.editAppointment(42);
    expect(router.navigate).toHaveBeenCalledWith(['/edit', 42]);
  });

  it('does nothing when the delete confirmation is cancelled', () => {
    spyOn(window, 'confirm').and.returnValue(false);

    component.deleteAppointment(future);

    expect(appointmentService.deleteAppointment).not.toHaveBeenCalled();
  });

  it('deletes the appointment when confirmed', async () => {
    spyOn(window, 'confirm').and.returnValue(true);
    component.ngOnInit();
    appointmentService.getAppointments.calls.reset();

    component.deleteAppointment(future);
    await Promise.resolve();

    expect(appointmentService.deleteAppointment).toHaveBeenCalledWith(future.id);
  });

  it('removes the linked calendar event before deleting when configured', async () => {
    spyOn(window, 'confirm').and.returnValue(true);
    googleCalendarService.isConfigured.and.returnValue(true);
    googleCalendarService.deleteCalendarEvent.and.returnValue(
      Promise.resolve()
    );

    const withEvent: Appointment = {
      ...future,
      googleCalendarEventId: 'event-123',
    };

    component.deleteAppointment(withEvent);
    await Promise.resolve();
    await Promise.resolve();

    expect(googleCalendarService.deleteCalendarEvent).toHaveBeenCalledWith(
      'event-123'
    );
    expect(appointmentService.deleteAppointment).toHaveBeenCalledWith(
      withEvent.id
    );
  });
});
