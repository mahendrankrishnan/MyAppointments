export interface Appointment {
  id: number;
  title: string;
  description?: string;
  appointmentDate: string;
  googleCalendarEventId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NewAppointment {
  title: string;
  description?: string;
  appointmentDate: string;
  googleCalendarEventId?: string;
}

