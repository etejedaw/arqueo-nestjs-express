import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { computed, inject, Injectable, signal } from "@angular/core";
import { Router } from "@angular/router";
import {
	catchError,
	firstValueFrom,
	from,
	map,
	type Observable,
	of,
	switchMap,
	tap,
	throwError
} from "rxjs";

import { environment } from "../../../environments/environment";
import {
	type AccessTokenResponse,
	type LoginCredentials,
	type User
} from "../models";

export const REFRESH_LOCK_NAME = "arqueo-refresh";

const REFRESH_TOKEN_ALREADY_ROTATED_STATUS = 409;

function isRotatedByAnotherTab(error: unknown): boolean {
	return (
		error instanceof HttpErrorResponse &&
		error.status === REFRESH_TOKEN_ALREADY_ROTATED_STATUS
	);
}

@Injectable({ providedIn: "root" })
export class AuthService {
	private readonly http = inject(HttpClient);
	private readonly router = inject(Router);

	private readonly accessToken = signal<string | null>(null);
	private readonly currentUser = signal<User | null>(null);

	readonly user = this.currentUser.asReadonly();
	readonly isLoggedIn = computed(() => this.accessToken() !== null);

	token(): string | null {
		return this.accessToken();
	}

	login(credentials: LoginCredentials): Observable<string> {
		return this.postForAccessToken("/auth/login", credentials);
	}

	refresh(): Observable<string> {
		const locks =
			typeof navigator === "undefined" ? undefined : navigator.locks;
		if (!locks) {
			return this.refreshRetryingRotatedToken();
		}
		return from(
			locks.request(REFRESH_LOCK_NAME, () =>
				firstValueFrom(this.refreshRetryingRotatedToken())
			)
		);
	}

	loadUser(): Observable<User> {
		return this.http
			.get<User>(`${environment.apiUrl}/users/me`)
			.pipe(tap(user => this.currentUser.set(user)));
	}

	restoreSession(): Observable<User | null> {
		return this.refresh().pipe(
			switchMap(() => this.loadUser()),
			catchError(() => of(null))
		);
	}

	logout(): Observable<void> {
		return this.http
			.post<void>(`${environment.apiUrl}/auth/logout`, null, {
				withCredentials: true
			})
			.pipe(
				catchError(() => of(undefined)),
				map(() => undefined),
				tap(() => this.clearSession())
			);
	}

	clearSession() {
		this.accessToken.set(null);
		this.currentUser.set(null);
		this.router.navigate(["/login"]);
	}

	private refreshRetryingRotatedToken(): Observable<string> {
		return this.postRefresh().pipe(
			catchError(error =>
				isRotatedByAnotherTab(error)
					? this.postRefresh()
					: throwError(() => error)
			)
		);
	}

	private postRefresh(): Observable<string> {
		return this.postForAccessToken("/auth/refresh", null);
	}

	private postForAccessToken(
		path: string,
		body: LoginCredentials | null
	): Observable<string> {
		return this.http
			.post<AccessTokenResponse>(`${environment.apiUrl}${path}`, body, {
				withCredentials: true
			})
			.pipe(
				map(response => response.accessToken),
				tap(token => this.accessToken.set(token))
			);
	}
}
