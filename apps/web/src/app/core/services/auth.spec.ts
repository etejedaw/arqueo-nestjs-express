import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";

import { environment } from "../../../environments/environment";
import { type User } from "../models";
import { AuthService, REFRESH_LOCK_NAME } from "./auth";

const api = environment.apiUrl;

const ada: User = {
	id: "8d5e1f8a-4a0b-4c43-9a8e-2f0c1b7d6e01",
	name: "Ada Lovelace",
	email: "ada@arqueo.local",
	role: "user"
};

describe("AuthService", () => {
	let service: AuthService;
	let httpTesting: HttpTestingController;
	const navigate = vi.fn();

	function createService() {
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				{ provide: Router, useValue: { navigate } }
			]
		});
		service = TestBed.inject(AuthService);
		httpTesting = TestBed.inject(HttpTestingController);
	}

	function signIn(token = "access-1") {
		service.login({ email: ada.email, password: "secret" }).subscribe();
		httpTesting
			.expectOne(`${api}/auth/login`)
			.flush({ accessToken: token });
	}

	beforeEach(() => {
		navigate.mockReset();
		vi.stubGlobal("navigator", { locks: undefined });
		localStorage.clear();
		createService();
	});

	afterEach(() => {
		httpTesting.verify();
		vi.unstubAllGlobals();
	});

	it("starts as a guest with no token and no user", () => {
		expect(service.token()).toBeNull();
		expect(service.user()).toBeNull();
		expect(service.isLoggedIn()).toBe(false);
	});

	describe("login", () => {
		it("posts the credentials with the cookie and keeps the access token in memory only", () => {
			const onToken = vi.fn();

			service
				.login({ email: ada.email, password: "secret" })
				.subscribe(onToken);

			const req = httpTesting.expectOne(`${api}/auth/login`);
			expect(req.request.method).toBe("POST");
			expect(req.request.body).toEqual({
				email: ada.email,
				password: "secret"
			});
			expect(req.request.withCredentials).toBe(true);
			req.flush({ accessToken: "access-1" });

			expect(onToken).toHaveBeenCalledWith("access-1");
			expect(service.token()).toBe("access-1");
			expect(service.isLoggedIn()).toBe(true);
			expect(localStorage.length).toBe(0);
			expect(sessionStorage.length).toBe(0);
		});

		it("stays a guest when the credentials are rejected", () => {
			const onError = vi.fn();

			service
				.login({ email: ada.email, password: "wrong" })
				.subscribe({ error: onError });
			httpTesting.expectOne(`${api}/auth/login`).flush(
				{
					statusCode: 401,
					code: "INVALID_CREDENTIALS",
					message: "The email or password is incorrect"
				},
				{ status: 401, statusText: "Unauthorized" }
			);

			expect(onError).toHaveBeenCalledTimes(1);
			expect(service.isLoggedIn()).toBe(false);
		});
	});

	describe("loadUser", () => {
		it("fetches the own profile and exposes it", () => {
			signIn();
			const onUser = vi.fn();

			service.loadUser().subscribe(onUser);
			const req = httpTesting.expectOne(`${api}/users/me`);
			expect(req.request.method).toBe("GET");
			req.flush(ada);

			expect(onUser).toHaveBeenCalledWith(ada);
			expect(service.user()).toEqual(ada);
		});
	});

	describe("refresh", () => {
		it("posts without a body, with the cookie, and stores the new token", () => {
			const onToken = vi.fn();

			service.refresh().subscribe(onToken);
			const req = httpTesting.expectOne(`${api}/auth/refresh`);
			expect(req.request.method).toBe("POST");
			expect(req.request.body).toBeNull();
			expect(req.request.withCredentials).toBe(true);
			req.flush({ accessToken: "access-2" });

			expect(onToken).toHaveBeenCalledWith("access-2");
			expect(service.token()).toBe("access-2");
		});

		it("retries once when another tab rotated the cookie within the grace window", () => {
			const onToken = vi.fn();

			service.refresh().subscribe(onToken);
			httpTesting.expectOne(`${api}/auth/refresh`).flush(
				{
					statusCode: 409,
					code: "REFRESH_TOKEN_ALREADY_ROTATED",
					message: "Your session was already renewed in another tab"
				},
				{ status: 409, statusText: "Conflict" }
			);
			httpTesting
				.expectOne(`${api}/auth/refresh`)
				.flush({ accessToken: "access-from-new-cookie" });

			expect(onToken).toHaveBeenCalledWith("access-from-new-cookie");
			expect(service.token()).toBe("access-from-new-cookie");
		});

		it("gives up after the single retry when the conflict repeats", () => {
			const onError = vi.fn();

			service.refresh().subscribe({ error: onError });
			for (let attempt = 0; attempt < 2; attempt++) {
				httpTesting
					.expectOne(`${api}/auth/refresh`)
					.flush(null, { status: 409, statusText: "Conflict" });
			}

			httpTesting.expectNone(`${api}/auth/refresh`);
			expect(onError.mock.calls[0][0].status).toBe(409);
			expect(service.token()).toBeNull();
		});

		it("does not retry a rejected refresh", () => {
			const onError = vi.fn();

			service.refresh().subscribe({ error: onError });
			httpTesting
				.expectOne(`${api}/auth/refresh`)
				.flush(null, { status: 401, statusText: "Unauthorized" });

			httpTesting.expectNone(`${api}/auth/refresh`);
			expect(onError.mock.calls[0][0].status).toBe(401);
		});

		it("serializes the refresh across tabs with a web lock", async () => {
			const request = vi.fn(
				(_name: string, task: () => Promise<string>) => task()
			);
			vi.stubGlobal("navigator", { locks: { request } });
			const onToken = vi.fn();

			service.refresh().subscribe(onToken);

			expect(request).toHaveBeenCalledWith(
				REFRESH_LOCK_NAME,
				expect.any(Function)
			);
			httpTesting
				.expectOne(`${api}/auth/refresh`)
				.flush({ accessToken: "locked-token" });
			await vi.waitFor(() =>
				expect(onToken).toHaveBeenCalledWith("locked-token")
			);
		});
	});

	describe("restoreSession", () => {
		it("recovers the session from the cookie and loads the user", () => {
			const onRestored = vi.fn();

			service.restoreSession().subscribe(onRestored);
			httpTesting
				.expectOne(`${api}/auth/refresh`)
				.flush({ accessToken: "restored" });
			httpTesting.expectOne(`${api}/users/me`).flush(ada);

			expect(onRestored).toHaveBeenCalledWith(ada);
			expect(service.isLoggedIn()).toBe(true);
			expect(service.user()).toEqual(ada);
		});

		it("starts as a guest without failing when there is no session cookie", () => {
			const onRestored = vi.fn();
			const onError = vi.fn();

			service
				.restoreSession()
				.subscribe({ next: onRestored, error: onError });
			httpTesting
				.expectOne(`${api}/auth/refresh`)
				.flush(null, { status: 401, statusText: "Unauthorized" });

			expect(onRestored).toHaveBeenCalledWith(null);
			expect(onError).not.toHaveBeenCalled();
			expect(service.isLoggedIn()).toBe(false);
			expect(navigate).not.toHaveBeenCalled();
		});
	});

	describe("logout", () => {
		it("closes the session on the server and then forgets it locally", () => {
			signIn();
			service.loadUser().subscribe();
			httpTesting.expectOne(`${api}/users/me`).flush(ada);

			service.logout().subscribe();
			const req = httpTesting.expectOne(`${api}/auth/logout`);
			expect(req.request.method).toBe("POST");
			expect(req.request.body).toBeNull();
			expect(req.request.withCredentials).toBe(true);
			expect(service.isLoggedIn()).toBe(true);
			req.flush(null, { status: 204, statusText: "No Content" });

			expect(service.token()).toBeNull();
			expect(service.user()).toBeNull();
			expect(navigate).toHaveBeenCalledWith(["/login"]);
		});

		it("forgets the session locally even when the server cannot be reached", () => {
			signIn();

			service.logout().subscribe();
			httpTesting
				.expectOne(`${api}/auth/logout`)
				.error(new ProgressEvent("error"), { status: 0 });

			expect(service.isLoggedIn()).toBe(false);
			expect(navigate).toHaveBeenCalledWith(["/login"]);
		});
	});

	it("clears the session and goes to login", () => {
		signIn();

		service.clearSession();

		expect(service.token()).toBeNull();
		expect(service.isLoggedIn()).toBe(false);
		expect(navigate).toHaveBeenCalledWith(["/login"]);
	});
});
