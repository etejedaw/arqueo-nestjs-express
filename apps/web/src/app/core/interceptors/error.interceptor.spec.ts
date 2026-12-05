import {
	HttpClient,
	HttpErrorResponse,
	provideHttpClient,
	withInterceptors
} from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { Subject } from "rxjs";

import { environment } from "../../../environments/environment";
import { AuthService } from "../services/auth";
import { ToastService } from "../services/toast";
import { errorInterceptor } from "./error.interceptor";

const api = environment.apiUrl;

function apiError(statusCode: number, code: string, message = "English") {
	return { statusCode, code, message };
}

describe("errorInterceptor", () => {
	let http: HttpClient;
	let httpTesting: HttpTestingController;
	let refresh$: Subject<string>;
	const auth = {
		refresh: vi.fn(),
		clearSession: vi.fn()
	};
	const toast = { warning: vi.fn() };

	beforeEach(() => {
		refresh$ = new Subject();
		auth.refresh.mockReset().mockReturnValue(refresh$);
		auth.clearSession.mockReset();
		toast.warning.mockReset();
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(withInterceptors([errorInterceptor])),
				provideHttpClientTesting(),
				{ provide: AuthService, useValue: auth },
				{ provide: ToastService, useValue: toast }
			]
		});
		http = TestBed.inject(HttpClient);
		httpTesting = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		refresh$.complete();
		httpTesting.verify();
	});

	function failWith(
		status: number,
		body: object | null = null,
		url = `${api}/thing`
	) {
		const onError = vi.fn<(error: HttpErrorResponse) => void>();
		http.get(url).subscribe({ error: onError });
		httpTesting.expectOne(url).flush(body, { status, statusText: "err" });
		return onError;
	}

	function unauthorized(url = `${api}/thing`) {
		const onNext = vi.fn();
		const onError = vi.fn<(error: HttpErrorResponse) => void>();
		const subscription = http
			.get(url)
			.subscribe({ next: onNext, error: onError });
		httpTesting.expectOne(url).flush(apiError(401, "UNAUTHORIZED"), {
			status: 401,
			statusText: "Unauthorized"
		});
		return { onNext, onError, subscription };
	}

	function finishRefreshWith(token: string) {
		refresh$.next(token);
		refresh$.complete();
	}

	function refreshFailsWith(status: number) {
		refresh$.error(new HttpErrorResponse({ status, statusText: "err" }));
	}

	it("lets successful responses through untouched", () => {
		const onNext = vi.fn();

		http.get(`${api}/thing`).subscribe(onNext);
		httpTesting.expectOne(`${api}/thing`).flush({ ok: true });

		expect(onNext).toHaveBeenCalledWith({ ok: true });
		expect(toast.warning).not.toHaveBeenCalled();
	});

	describe("toasts", () => {
		it("warns in Spanish with the message mapped from the code on a 409 and rethrows", () => {
			const onError = failWith(
				409,
				apiError(
					409,
					"PERIOD_ALREADY_EXISTS",
					"That month already exists"
				)
			);

			expect(toast.warning).toHaveBeenCalledWith("Ese mes ya existe.");
			expect(onError.mock.calls[0][0].status).toBe(409);
		});

		it("falls back to the API message when the code is not in the map", () => {
			failWith(409, apiError(409, "BRAND_NEW_CONFLICT", "Something new"));

			expect(toast.warning).toHaveBeenCalledWith("Something new");
		});

		it("falls back to a generic Spanish message when the body is not an API error", () => {
			failWith(409, null);

			expect(toast.warning).toHaveBeenCalledWith(
				"Algo salió mal. Inténtalo de nuevo."
			);
		});

		it("summarizes a validation failure on a 422", () => {
			failWith(422, {
				...apiError(422, "VALIDATION_FAILED"),
				details: [{ field: "name", messages: ["Is required"] }]
			});

			expect(toast.warning).toHaveBeenCalledWith(
				"Revisa los datos: hay campos con valores no válidos."
			);
		});

		it("asks to wait on a 429", () => {
			const onError = failWith(429, apiError(429, "TOO_MANY_REQUESTS"));

			expect(toast.warning).toHaveBeenCalledWith(
				"Demasiados intentos. Espera un momento y vuelve a intentarlo."
			);
			expect(onError).toHaveBeenCalledTimes(1);
		});

		it.each(["refresh", "logout"])(
			"stays silent when the background %s request is rate limited or conflicts",
			path => {
				for (const status of [409, 429]) {
					const onError = vi.fn();
					http.post(`${api}/auth/${path}`, null).subscribe({
						error: onError
					});
					httpTesting
						.expectOne(`${api}/auth/${path}`)
						.flush(null, { status, statusText: "err" });
					expect(onError).toHaveBeenCalledTimes(1);
				}

				expect(toast.warning).not.toHaveBeenCalled();
			}
		);

		it("rethrows other statuses without toasts or refresh", () => {
			const onError = failWith(500, apiError(500, "INTERNAL_ERROR"));

			expect(onError.mock.calls[0][0].status).toBe(500);
			expect(toast.warning).not.toHaveBeenCalled();
			expect(auth.refresh).not.toHaveBeenCalled();
		});

		it("rethrows a 404 untouched, without toast or refresh", () => {
			const onError = failWith(404, apiError(404, "PERIOD_NOT_FOUND"));

			expect(onError.mock.calls[0][0].error.code).toBe(
				"PERIOD_NOT_FOUND"
			);
			expect(toast.warning).not.toHaveBeenCalled();
			expect(auth.refresh).not.toHaveBeenCalled();
		});
	});

	describe("on a 401", () => {
		it.each(["login", "refresh", "logout"])(
			"does not refresh when /auth/%s itself answers 401",
			path => {
				const onError = vi.fn();

				http.post(`${api}/auth/${path}`, null).subscribe({
					error: onError
				});
				httpTesting
					.expectOne(`${api}/auth/${path}`)
					.flush(null, { status: 401, statusText: "Unauthorized" });

				expect(auth.refresh).not.toHaveBeenCalled();
				expect(onError).toHaveBeenCalledTimes(1);
			}
		);

		it("refreshes the session and retries with the new token", () => {
			const { onNext } = unauthorized();
			expect(auth.refresh).toHaveBeenCalledTimes(1);

			finishRefreshWith("new-token");

			const retry = httpTesting.expectOne(`${api}/thing`);
			expect(retry.request.headers.get("Authorization")).toBe(
				"Bearer new-token"
			);
			retry.flush({ ok: true });
			expect(onNext).toHaveBeenCalledWith({ ok: true });
			expect(auth.clearSession).not.toHaveBeenCalled();
		});

		it("shares one refresh between concurrent 401s and retries all of them", () => {
			const first = unauthorized(`${api}/first`);
			const second = unauthorized(`${api}/second`);
			expect(auth.refresh).toHaveBeenCalledTimes(1);

			finishRefreshWith("fresh");

			for (const url of [`${api}/first`, `${api}/second`]) {
				const retry = httpTesting.expectOne(url);
				expect(retry.request.headers.get("Authorization")).toBe(
					"Bearer fresh"
				);
				retry.flush({ url });
			}
			expect(first.onNext).toHaveBeenCalledWith({ url: `${api}/first` });
			expect(second.onNext).toHaveBeenCalledWith({
				url: `${api}/second`
			});
		});

		it("starts a new refresh on the next 401 once the shared one finished", () => {
			unauthorized(`${api}/first`);
			finishRefreshWith("fresh");
			httpTesting.expectOne(`${api}/first`).flush({});

			refresh$ = new Subject();
			auth.refresh.mockReturnValue(refresh$);
			const next = unauthorized(`${api}/second`);
			expect(auth.refresh).toHaveBeenCalledTimes(2);

			finishRefreshWith("fresher");
			const retry = httpTesting.expectOne(`${api}/second`);
			expect(retry.request.headers.get("Authorization")).toBe(
				"Bearer fresher"
			);
			retry.flush({});
			expect(next.onNext).toHaveBeenCalledTimes(1);
		});

		it("does not clear the session when the retry after a good refresh fails with 500", () => {
			const { onError } = unauthorized();
			finishRefreshWith("fresh");

			httpTesting
				.expectOne(`${api}/thing`)
				.flush(null, { status: 500, statusText: "err" });

			expect(auth.clearSession).not.toHaveBeenCalled();
			expect(onError.mock.calls[0][0].status).toBe(500);
		});

		describe("when the request that started the refresh goes away", () => {
			it("still retries the requests waiting behind it", () => {
				const leader = unauthorized(`${api}/typeahead`);
				const follower = unauthorized(`${api}/profile`);

				leader.subscription.unsubscribe();
				finishRefreshWith("fresh");

				const retry = httpTesting.expectOne(`${api}/profile`);
				expect(retry.request.headers.get("Authorization")).toBe(
					"Bearer fresh"
				);
				retry.flush({ ok: true });
				expect(follower.onNext).toHaveBeenCalledWith({ ok: true });
				httpTesting.expectNone(`${api}/typeahead`);
				expect(auth.refresh).toHaveBeenCalledTimes(1);
			});

			it("keeps the refresh running even when every request is cancelled", () => {
				const first = unauthorized(`${api}/first`);
				const second = unauthorized(`${api}/second`);

				first.subscription.unsubscribe();
				second.subscription.unsubscribe();

				expect(refresh$.observed).toBe(true);
				finishRefreshWith("fresh");
				httpTesting.expectNone(`${api}/first`);
				httpTesting.expectNone(`${api}/second`);
				expect(auth.clearSession).not.toHaveBeenCalled();
			});

			it("lets a 401 that arrives after the cancellation join the same refresh", () => {
				const leader = unauthorized(`${api}/first`);
				leader.subscription.unsubscribe();
				const late = unauthorized(`${api}/late`);

				expect(auth.refresh).toHaveBeenCalledTimes(1);
				finishRefreshWith("fresh");

				httpTesting.expectOne(`${api}/late`).flush({ id: "late" });
				expect(late.onNext).toHaveBeenCalledWith({ id: "late" });
			});
		});

		describe("when the refresh fails", () => {
			it.each([401, 403])(
				"clears the session once and errors every waiting request when the refresh is rejected with %i",
				status => {
					const first = unauthorized(`${api}/first`);
					const second = unauthorized(`${api}/second`);

					refreshFailsWith(status);

					expect(auth.clearSession).toHaveBeenCalledTimes(1);
					expect(first.onError).toHaveBeenCalledTimes(1);
					expect(first.onError.mock.calls[0][0].status).toBe(status);
					expect(second.onError).toHaveBeenCalledTimes(1);
					expect(second.onError.mock.calls[0][0].status).toBe(401);
				}
			);

			it.each([0, 429, 500, 503])(
				"keeps the session and propagates the error when the refresh answers %i",
				status => {
					const first = unauthorized(`${api}/first`);
					const second = unauthorized(`${api}/second`);

					refreshFailsWith(status);

					expect(auth.clearSession).not.toHaveBeenCalled();
					expect(first.onError.mock.calls[0][0].status).toBe(status);
					expect(second.onError).toHaveBeenCalledTimes(1);
				}
			);

			it("clears the session when the refresh still conflicts after its own retry", () => {
				const { onError } = unauthorized();

				refreshFailsWith(409);

				expect(auth.clearSession).toHaveBeenCalledTimes(1);
				expect(onError.mock.calls[0][0].status).toBe(409);
			});

			it("tries to refresh again on the next 401 after a failed refresh", () => {
				unauthorized(`${api}/first`);
				refreshFailsWith(401);

				refresh$ = new Subject();
				auth.refresh.mockReturnValue(refresh$);
				unauthorized(`${api}/second`);

				expect(auth.refresh).toHaveBeenCalledTimes(2);
				refreshFailsWith(401);
			});
		});

		describe("when the refresh ends without a token", () => {
			it("clears the session instead of retrying with an empty bearer", () => {
				const first = unauthorized(`${api}/first`);
				const second = unauthorized(`${api}/second`);

				refresh$.complete();

				httpTesting.expectNone(`${api}/first`);
				httpTesting.expectNone(`${api}/second`);
				expect(first.onError.mock.calls[0][0].status).toBe(401);
				expect(second.onError.mock.calls[0][0].status).toBe(401);
				expect(auth.clearSession).toHaveBeenCalledTimes(1);
			});

			it("treats an empty token as no token", () => {
				const { onError } = unauthorized();

				finishRefreshWith("");

				httpTesting.expectNone(`${api}/thing`);
				expect(onError.mock.calls[0][0].status).toBe(401);
				expect(auth.clearSession).toHaveBeenCalledTimes(1);
			});
		});
	});
});
