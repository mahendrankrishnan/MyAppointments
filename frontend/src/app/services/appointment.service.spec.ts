import { TestBed } from '@angular/core/testing';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  AppointmentService,
  GenerateDescriptionRequest,
} from './appointment.service';
import { Appointment, NewAppointment } from '../models/appointment.model';

describe('AppointmentService', () => {
  const apiUrl = 'http://localhost:4206';
  let service: AppointmentService;
  let httpMock: HttpTestingController;

  const mockAppointment: Appointment = {
    id: 1,
    title: 'Dentist',
    description: 'Cleaning',
    appointmentDate: '2026-07-20T10:00:00.000Z',
    createdAt: '2026-07-01T10:00:00.000Z',
    updatedAt: '2026-07-01T10:00:00.000Z',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        AppointmentService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(AppointmentService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should fetch all appointments', () => {
    const appointments: Appointment[] = [mockAppointment];

    service.getAppointments().subscribe((result) => {
      expect(result).toEqual(appointments);
    });

    const req = httpMock.expectOne(`${apiUrl}/appointments`);
    expect(req.request.method).toBe('GET');
    req.flush(appointments);
  });

  it('should fetch a single appointment by id', () => {
    service.getAppointment(1).subscribe((result) => {
      expect(result).toEqual(mockAppointment);
    });

    const req = httpMock.expectOne(`${apiUrl}/appointments/1`);
    expect(req.request.method).toBe('GET');
    req.flush(mockAppointment);
  });

  it('should create an appointment with a POST body', () => {
    const newAppointment: NewAppointment = {
      title: 'Dentist',
      description: 'Cleaning',
      appointmentDate: '2026-07-20T10:00:00.000Z',
    };

    service.createAppointment(newAppointment).subscribe((result) => {
      expect(result).toEqual(mockAppointment);
    });

    const req = httpMock.expectOne(`${apiUrl}/appointments`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(newAppointment);
    req.flush(mockAppointment);
  });

  it('should update an appointment with a PUT body', () => {
    const changes: Partial<NewAppointment> = { title: 'Updated' };

    service.updateAppointment(1, changes).subscribe((result) => {
      expect(result.title).toBe('Dentist');
    });

    const req = httpMock.expectOne(`${apiUrl}/appointments/1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(changes);
    req.flush(mockAppointment);
  });

  it('should delete an appointment', () => {
    service.deleteAppointment(1).subscribe((result) => {
      expect(result).toBeNull();
    });

    const req = httpMock.expectOne(`${apiUrl}/appointments/1`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
  });

  it('should post to the AI endpoint when generating a description', () => {
    const input: GenerateDescriptionRequest = {
      title: 'Dentist',
      mode: 'custom',
      appointmentDate: '2026-07-20',
      appointmentTime: '10:00',
    };

    service.generateDescription(input).subscribe((result) => {
      expect(result.description).toBe('A generated description.');
    });

    const req = httpMock.expectOne(`${apiUrl}/ai/generate-description`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(input);
    req.flush({ description: 'A generated description.' });
  });

  it('should propagate errors from the API', () => {
    let errorStatus: number | undefined;

    service.getAppointments().subscribe({
      next: () => fail('expected an error, not appointments'),
      error: (error) => {
        errorStatus = error.status;
      },
    });

    const req = httpMock.expectOne(`${apiUrl}/appointments`);
    req.flush('Server error', { status: 500, statusText: 'Server Error' });

    expect(errorStatus).toBe(500);
  });
});
