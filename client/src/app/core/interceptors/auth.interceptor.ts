import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { API_BASE } from '../server-url';
import { AuthService } from '../services/auth.service';

/** Adds the session token to API calls, and signs out when the server says the session is gone. */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
    const auth = inject(AuthService);
    const token = auth.token();
    const authorized =
        token && request.url.startsWith(`${API_BASE}/`) ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request;
    return next(authorized).pipe(
        catchError((error: unknown) => {
            const isAuthCall = request.url.includes('/auth/login') || request.url.includes('/auth/register');
            if (error instanceof HttpErrorResponse && error.status === 401 && token && !isAuthCall) void auth.sessionLost();
            return throwError(() => error);
        }),
    );
};
