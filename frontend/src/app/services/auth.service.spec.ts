import { TestBed } from '@angular/core/testing';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { AuthService } from './auth.service';
import {
  LoginResponse,
  REQUIRED_APP_NAME,
  UserApplicationsRolesResponse,
} from '../models/auth.model';

describe('AuthService', () => {
  const apiUrl = 'http://localhost:4501/api';
  let service: AuthService;
  let httpMock: HttpTestingController;

  const user = {
    id: 5,
    username: 'jdoe',
    email: 'jdoe@example.com',
    phone: '555-1234',
  };

  const loginResponse: LoginResponse = {
    message: 'ok',
    token: 'test-token',
    user,
    applications: [],
  };

  const accessGranted: UserApplicationsRolesResponse = {
    userId: 5,
    applications: [
      {
        id: 1,
        appName: REQUIRED_APP_NAME,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        roles: [
          {
            id: 2,
            roleName: 'Admin',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
    ],
  };

  const accessDenied: UserApplicationsRolesResponse = {
    userId: 5,
    applications: [
      {
        id: 9,
        appName: 'SomeOtherApp',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        roles: [],
      },
    ],
  };

  beforeEach(() => {
    localStorage.clear();

    TestBed.configureTestingModule({
      providers: [
        AuthService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  describe('hasRequiredAccess', () => {
    it('returns true when the required app has at least one role', () => {
      expect(service.hasRequiredAccess(accessGranted)).toBe(true);
    });

    it('returns false when the required app has no roles', () => {
      expect(
        service.hasRequiredAccess({
          userId: 5,
          applications: [
            {
              id: 1,
              appName: REQUIRED_APP_NAME,
              createdAt: '',
              updatedAt: '',
              roles: [],
            },
          ],
        })
      ).toBe(false);
    });

    it('returns false when the required app is missing', () => {
      expect(service.hasRequiredAccess(accessDenied)).toBe(false);
    });
  });

  describe('login', () => {
    it('authenticates and stores data when access is granted', () => {
      let result: LoginResponse | undefined;

      service
        .login({ email: user.email, phone: user.phone, password: 'pw' })
        .subscribe((response) => {
          result = response;
        });

      const loginReq = httpMock.expectOne(`${apiUrl}/auth/login`);
      expect(loginReq.request.method).toBe('POST');
      loginReq.flush(loginResponse);

      const rolesReq = httpMock.expectOne(
        `${apiUrl}/users/${user.id}/applications-roles`
      );
      expect(rolesReq.request.headers.get('Authorization')).toBe(
        'Bearer test-token'
      );
      rolesReq.flush(accessGranted);

      expect(result).toEqual(loginResponse);
      expect(service.isAuthenticated()).toBe(true);
      expect(service.currentUser()).toEqual(user);
      expect(localStorage.getItem('auth_token')).toBe('test-token');
    });

    it('denies access and does not authenticate when the app/role is missing', () => {
      let accessDeniedError: { accessDenied?: boolean } | undefined;

      service
        .login({ email: user.email, phone: user.phone, password: 'pw' })
        .subscribe({
          next: () => fail('expected access to be denied'),
          error: (error) => {
            accessDeniedError = error;
          },
        });

      httpMock.expectOne(`${apiUrl}/auth/login`).flush(loginResponse);
      httpMock
        .expectOne(`${apiUrl}/users/${user.id}/applications-roles`)
        .flush(accessDenied);

      expect(accessDeniedError?.accessDenied).toBe(true);
      expect(service.isAuthenticated()).toBe(false);
      expect(localStorage.getItem('auth_token')).toBeNull();
    });
  });

  describe('validateSession', () => {
    it('returns false immediately when there is no stored session', (done) => {
      service.validateSession().subscribe((valid) => {
        expect(valid).toBe(false);
        done();
      });

      httpMock.expectNone(`${apiUrl}/users/${user.id}/applications-roles`);
    });

    it('returns true and keeps the session when access is still valid', (done) => {
      localStorage.setItem('auth_token', 'test-token');
      localStorage.setItem('auth_user', JSON.stringify(user));
      service.currentUser.set(user);
      service.isAuthenticated.set(true);

      service.validateSession().subscribe((valid) => {
        expect(valid).toBe(true);
        done();
      });

      httpMock
        .expectOne(`${apiUrl}/users/${user.id}/applications-roles`)
        .flush(accessGranted);
    });

    it('logs out when access is revoked', (done) => {
      localStorage.setItem('auth_token', 'test-token');
      localStorage.setItem('auth_user', JSON.stringify(user));
      service.currentUser.set(user);
      service.isAuthenticated.set(true);

      service.validateSession().subscribe((valid) => {
        expect(valid).toBe(false);
        expect(service.isAuthenticated()).toBe(false);
        expect(localStorage.getItem('auth_token')).toBeNull();
        done();
      });

      httpMock
        .expectOne(`${apiUrl}/users/${user.id}/applications-roles`)
        .flush(accessDenied);
    });
  });

  describe('logout', () => {
    it('clears stored auth data and signals', () => {
      localStorage.setItem('auth_token', 'test-token');
      localStorage.setItem('auth_user', JSON.stringify(user));
      service.currentUser.set(user);
      service.isAuthenticated.set(true);

      service.logout();

      expect(service.isAuthenticated()).toBe(false);
      expect(service.currentUser()).toBeNull();
      expect(localStorage.getItem('auth_token')).toBeNull();
      expect(localStorage.getItem('auth_user')).toBeNull();
    });
  });
});
