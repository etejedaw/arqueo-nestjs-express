import "@testing-library/jest-dom/vitest";

import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { ChangeDetectionStrategy, Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router, RouterOutlet } from "@angular/router";
import { render, screen } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { environment } from "../../../../environments/environment";
import { type User } from "../../../core/models";
import { AuthService } from "../../../core/services/auth";
import { Login } from "./login";

@Component({
	selector: "app-landing-stub",
	template: `<h1>Inicio de prueba</h1>`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class LandingStub {}

@Component({
	selector: "app-login-host",
	imports: [RouterOutlet],
	template: `<router-outlet />`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class LoginHost {}

const api = environment.apiUrl;

const ada: User = {
	id: "8d5e1f8a-4a0b-4c43-9a8e-2f0c1b7d6e01",
	name: "Ada Lovelace",
	email: "ada@arqueo.local",
	role: "user"
};

const invalidCredentials = {
	statusCode: 401,
	code: "INVALID_CREDENTIALS",
	message: "The email or password is incorrect"
};

describe("Login interaction", () => {
	let httpTesting: HttpTestingController;
	let loginBodies: unknown[];

	async function renderLogin(initialRoute = "/login") {
		const result = await render(LoginHost, {
			providers: [provideHttpClient(), provideHttpClientTesting()],
			routes: [
				{ path: "login", component: Login },
				{ path: "", pathMatch: "full", component: LandingStub },
				{ path: "403", component: LandingStub }
			],
			initialRoute: router => router.parseUrl(initialRoute)
		});
		httpTesting = TestBed.inject(HttpTestingController);
		return result;
	}

	function answerLogin(
		body: object | null,
		init?: { status: number; statusText: string }
	) {
		const request = httpTesting.expectOne(`${api}/auth/login`);
		expect(request.request.method).toBe("POST");
		expect(request.request.withCredentials).toBe(true);
		loginBodies.push(request.request.body);
		request.flush(body, init);
	}

	function emailField() {
		return screen.getByLabelText("Email");
	}

	function passwordField() {
		return screen.getByLabelText("Contraseña");
	}

	function submitButton() {
		return screen.getByRole("button", { name: /entrar|entrando/i });
	}

	beforeEach(() => {
		loginBodies = [];
	});

	afterEach(() => {
		httpTesting.verify();
	});

	it("signs in, keeps the token only in memory, loads the profile and goes home", async () => {
		const user = userEvent.setup();
		await renderLogin();

		await user.type(emailField(), "ada@arqueo.local");
		await user.type(passwordField(), "Qx7mRt2kPw9nLz4v");
		await user.click(submitButton());

		answerLogin({ accessToken: "access-1" });
		expect(loginBodies).toEqual([
			{ email: "ada@arqueo.local", password: "Qx7mRt2kPw9nLz4v" }
		]);
		expect(
			await screen.findByRole("button", { name: "Entrando…" })
		).toHaveAttribute("aria-busy", "true");

		const profile = httpTesting.expectOne(`${api}/users/me`);
		expect(profile.request.method).toBe("GET");
		profile.flush(ada);

		expect(
			await screen.findByRole("heading", { name: "Inicio de prueba" })
		).toBeInTheDocument();
		expect(TestBed.inject(Router).url).toBe("/");
		const auth = TestBed.inject(AuthService);
		expect(auth.token()).toBe("access-1");
		expect(auth.user()).toEqual(ada);
		expect(localStorage.length).toBe(0);
	});

	it("explains wrong credentials in Spanish and hides the error once the user edits them", async () => {
		const user = userEvent.setup();
		await renderLogin();

		await user.type(emailField(), "ada@arqueo.local");
		await user.type(passwordField(), "wrong-pass");
		await user.click(submitButton());
		answerLogin(invalidCredentials, {
			status: 401,
			statusText: "Unauthorized"
		});

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"El email o la contraseña no son correctos."
		);
		expect(submitButton()).toHaveAccessibleName("Entrar");
		expect(TestBed.inject(AuthService).isLoggedIn()).toBe(false);

		await user.type(passwordField(), "!");
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();

		await user.type(passwordField(), "{Backspace}");
		expect(screen.getByRole("alert")).toHaveTextContent(
			"El email o la contraseña no son correctos."
		);

		await user.clear(passwordField());
		await user.type(passwordField(), "Qx7mRt2kPw9nLz4v");
		await user.click(submitButton());
		answerLogin({ accessToken: "access-1" });
		httpTesting.expectOne(`${api}/users/me`).flush(ada);

		expect(
			await screen.findByRole("heading", { name: "Inicio de prueba" })
		).toBeInTheDocument();
		expect(loginBodies).toEqual([
			{ email: "ada@arqueo.local", password: "wrong-pass" },
			{ email: "ada@arqueo.local", password: "Qx7mRt2kPw9nLz4v" }
		]);
	});

	it("does not call the API with empty fields and says what is missing", async () => {
		const user = userEvent.setup();
		await renderLogin();

		await user.click(submitButton());

		httpTesting.expectNone(`${api}/auth/login`);
		expect(emailField()).toHaveAttribute("aria-invalid", "true");
		expect(emailField()).toHaveAccessibleDescription("Ingresa tu email.");
		expect(passwordField()).toHaveAttribute("aria-invalid", "true");
		expect(passwordField()).toHaveAccessibleDescription(
			"Ingresa tu contraseña."
		);
		expect(emailField()).toHaveFocus();

		await user.type(emailField(), "ada");
		expect(emailField()).toHaveAccessibleDescription(
			"Ingresa un email válido."
		);

		await user.type(emailField(), "@arqueo.local");
		expect(emailField()).not.toHaveAttribute("aria-invalid");
		await user.click(submitButton());

		httpTesting.expectNone(`${api}/auth/login`);
		expect(passwordField()).toHaveFocus();
	});

	it("returns to the requested page after signing in", async () => {
		const user = userEvent.setup();
		await renderLogin("/login?returnUrl=%2F403");

		await user.type(emailField(), "ada@arqueo.local");
		await user.type(passwordField(), "Qx7mRt2kPw9nLz4v");
		await user.click(submitButton());
		answerLogin({ accessToken: "access-1" });
		httpTesting.expectOne(`${api}/users/me`).flush(ada);

		await screen.findByRole("heading", { name: "Inicio de prueba" });
		expect(TestBed.inject(Router).url).toBe("/403");
	});

	it.each([
		["another site", "https%3A%2F%2Fevil.example%2Fphish"],
		["a protocol-relative url", "%2F%2Fevil.example"],
		["the login page itself", "%2Flogin"]
	])(
		"ignores a returnUrl pointing to %s and goes home",
		async (_case, returnUrl) => {
			const user = userEvent.setup();
			await renderLogin(`/login?returnUrl=${returnUrl}`);

			await user.type(emailField(), "ada@arqueo.local");
			await user.type(passwordField(), "Qx7mRt2kPw9nLz4v");
			await user.click(submitButton());
			answerLogin({ accessToken: "access-1" });
			httpTesting.expectOne(`${api}/users/me`).flush(ada);

			await screen.findByRole("heading", { name: "Inicio de prueba" });
			expect(TestBed.inject(Router).url).toBe("/");
		}
	);

	it("still enters the app when the profile cannot be loaded", async () => {
		const user = userEvent.setup();
		await renderLogin();

		await user.type(emailField(), "ada@arqueo.local");
		await user.type(passwordField(), "Qx7mRt2kPw9nLz4v");
		await user.click(submitButton());
		answerLogin({ accessToken: "access-1" });
		httpTesting
			.expectOne(`${api}/users/me`)
			.flush(null, { status: 500, statusText: "Server Error" });

		await screen.findByRole("heading", { name: "Inicio de prueba" });
		expect(TestBed.inject(AuthService).isLoggedIn()).toBe(true);
	});

	it("sends one request when Enter is pressed again before the answer", async () => {
		const user = userEvent.setup();
		await renderLogin();

		await user.type(emailField(), "ada@arqueo.local");
		await user.type(passwordField(), "Qx7mRt2kPw9nLz4v{Enter}");
		await user.type(passwordField(), "{Enter}{Enter}");
		await user.click(submitButton());

		const requests = httpTesting.match(`${api}/auth/login`);
		expect(requests).toHaveLength(1);
		requests[0].flush(invalidCredentials, {
			status: 401,
			statusText: "Unauthorized"
		});
		expect(await screen.findByRole("alert")).toBeInTheDocument();
	});

	it.each([
		[
			"a rate limit",
			{ statusCode: 429, code: "TOO_MANY_REQUESTS", message: "Too many" },
			{ status: 429, statusText: "Too Many Requests" },
			"Demasiados intentos. Espera un momento y vuelve a intentarlo."
		],
		[
			"a server failure",
			null,
			{ status: 500, statusText: "Server Error" },
			"No pudimos iniciar sesión. Inténtalo de nuevo en un momento."
		]
	])(
		"explains %s inline and lets the user retry",
		async (_case, body, init, message) => {
			const user = userEvent.setup();
			await renderLogin();

			await user.type(emailField(), "ada@arqueo.local");
			await user.type(passwordField(), "Qx7mRt2kPw9nLz4v");
			await user.click(submitButton());
			answerLogin(body, init);

			expect(await screen.findByRole("alert")).toHaveTextContent(message);
			expect(submitButton()).toHaveAccessibleName("Entrar");
			expect(submitButton()).not.toHaveAttribute("aria-busy");
		}
	);

	it("explains a network failure without leaving the form stuck", async () => {
		const user = userEvent.setup();
		await renderLogin();

		await user.type(emailField(), "ada@arqueo.local");
		await user.type(passwordField(), "Qx7mRt2kPw9nLz4v");
		await user.click(submitButton());
		httpTesting
			.expectOne(`${api}/auth/login`)
			.error(new ProgressEvent("error"), { status: 0 });

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"No pudimos conectar con el servidor."
		);
		expect(submitButton()).toHaveAccessibleName("Entrar");
	});

	it("reveals the password on demand", async () => {
		const user = userEvent.setup();
		await renderLogin();

		expect(passwordField()).toHaveAttribute("type", "password");

		await user.click(
			screen.getByRole("button", { name: "Mostrar contraseña" })
		);

		expect(passwordField()).toHaveAttribute("type", "text");
		await user.click(
			screen.getByRole("button", { name: "Ocultar contraseña" })
		);
		expect(passwordField()).toHaveAttribute("type", "password");
	});
});
