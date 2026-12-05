import {
	HttpErrorResponse,
	type HttpHandlerFn,
	type HttpRequest
} from "@angular/common/http";
import { inject } from "@angular/core";
import {
	AsyncSubject,
	catchError,
	type Observable,
	switchMap,
	take,
	throwError
} from "rxjs";

import { environment } from "../../../environments/environment";
import { AuthService } from "../services/auth";
import { ToastService } from "../services/toast";
import { errorMessage } from "../utils/error-messages";
import { isToastedByErrorInterceptor } from "../utils/toasted-error-statuses";

const UNAUTHORIZED_STATUS = 401;
const TOO_MANY_REQUESTS_STATUS = 429;
const FIRST_SERVER_ERROR_STATUS = 500;
const GENERIC_ERROR_MESSAGE = "Algo salió mal. Inténtalo de nuevo.";
const REFRESH_LEFT_NO_TOKEN = Symbol("refresh-left-no-token");

let pendingRefresh: Observable<string> | null = null;

export function errorInterceptor(
	req: HttpRequest<unknown>,
	next: HttpHandlerFn
) {
	const auth = inject(AuthService);
	const toast = inject(ToastService);

	return next(req).pipe(
		catchError((error: unknown) => {
			if (!(error instanceof HttpErrorResponse)) {
				return throwError(() => error);
			}

			if (isToastedByErrorInterceptor(error.status)) {
				if (!isSilentAuthRequest(req.url)) {
					toast.warning(errorMessage(error, GENERIC_ERROR_MESSAGE));
				}
				return throwError(() => error);
			}

			if (
				error.status !== UNAUTHORIZED_STATUS ||
				isAuthRequest(req.url)
			) {
				return throwError(() => error);
			}

			const startsRefresh = pendingRefresh === null;
			return sharedRefresh(auth).pipe(
				catchError(refreshError =>
					throwError(() =>
						startsRefresh && refreshError !== REFRESH_LEFT_NO_TOKEN
							? refreshError
							: error
					)
				),
				switchMap(token =>
					next(
						req.clone({
							headers: req.headers.set(
								"Authorization",
								`Bearer ${token}`
							)
						})
					)
				)
			);
		})
	);
}

function sharedRefresh(auth: AuthService): Observable<string> {
	if (pendingRefresh) {
		return pendingRefresh;
	}
	const refreshOutcome = new AsyncSubject<string>();
	const sharedOutcome = refreshOutcome.asObservable();
	pendingRefresh = sharedOutcome;

	auth.refresh()
		.pipe(take(1))
		.subscribe({
			next: token => {
				pendingRefresh = null;
				if (!token) {
					auth.clearSession();
					refreshOutcome.error(REFRESH_LEFT_NO_TOKEN);
					return;
				}
				refreshOutcome.next(token);
				refreshOutcome.complete();
			},
			error: refreshError => {
				pendingRefresh = null;
				if (!keepsSessionOnRefreshFailure(refreshError)) {
					auth.clearSession();
				}
				refreshOutcome.error(refreshError);
			},
			complete: () => {
				if (pendingRefresh !== sharedOutcome) {
					return;
				}
				pendingRefresh = null;
				auth.clearSession();
				refreshOutcome.error(REFRESH_LEFT_NO_TOKEN);
			}
		});

	return sharedOutcome;
}

function keepsSessionOnRefreshFailure(error: unknown): boolean {
	return (
		error instanceof HttpErrorResponse &&
		(error.status === 0 ||
			error.status === TOO_MANY_REQUESTS_STATUS ||
			error.status >= FIRST_SERVER_ERROR_STATUS)
	);
}

function isAuthRequest(url: string): boolean {
	return url.startsWith(`${environment.apiUrl}/auth/`);
}

function isSilentAuthRequest(url: string): boolean {
	return (
		url.startsWith(`${environment.apiUrl}/auth/refresh`) ||
		url.startsWith(`${environment.apiUrl}/auth/logout`)
	);
}
