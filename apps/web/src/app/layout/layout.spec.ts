import "@testing-library/jest-dom/vitest";

import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { render, screen, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";
import { Subject } from "rxjs";

import { type User } from "../core/models";
import { AuthService } from "../core/services/auth";
import { ToastService } from "../core/services/toast";
import { Layout } from "./layout";

describe("Layout", () => {
	const user = signal<User | null>(null);
	let logout$: Subject<void>;
	const auth = { user, logout: vi.fn() };
	const toasts = { registerTemplate: vi.fn(), unregisterTemplate: vi.fn() };

	async function renderLayout() {
		await render(Layout, {
			providers: [
				provideRouter([]),
				{ provide: AuthService, useValue: auth },
				{ provide: ToastService, useValue: toasts }
			]
		});
	}

	beforeEach(() => {
		user.set({
			id: "1",
			name: "Ada Lovelace",
			email: "ada@arqueo.local",
			role: "user"
		});
		logout$ = new Subject();
		auth.logout.mockReset().mockReturnValue(logout$);
		toasts.registerTemplate.mockReset();
	});

	afterEach(() => {
		logout$.complete();
	});

	it("shows the brand linking home, the user's name and the logout button", async () => {
		await renderLayout();

		expect(
			screen.getByRole("link", { name: "Arqueo, inicio" })
		).toHaveAttribute("href", "/");
		expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Cerrar sesión" })
		).toBeInTheDocument();
	});

	it("puts the page in a focusable main landmark reachable from the skip link", async () => {
		await renderLayout();

		expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
		expect(
			screen.getByRole("link", { name: "Saltar al contenido" })
		).toHaveAttribute("href", "#main-content");
	});

	it("links to the contacts from the main navigation", async () => {
		await renderLayout();

		expect(
			within(
				screen.getByRole("navigation", { name: "Principal" })
			).getByRole("link", { name: "Contactos" })
		).toHaveAttribute("href", "/contacts");
	});

	it("mounts the single toast container", async () => {
		await renderLayout();

		expect(toasts.registerTemplate).toHaveBeenCalledTimes(1);
	});

	it("logs out once even when the button is pressed repeatedly", async () => {
		const clicker = userEvent.setup();
		await renderLayout();
		const button = screen.getByRole("button", { name: "Cerrar sesión" });

		await clicker.tripleClick(button);

		expect(auth.logout).toHaveBeenCalledTimes(1);
		expect(button).toHaveAttribute("aria-busy", "true");
		logout$.next();
		logout$.complete();
	});

	it("leaves the name out while the profile is not loaded", async () => {
		user.set(null);
		await renderLayout();

		expect(screen.queryByText("Ada Lovelace")).not.toBeInTheDocument();
		expect(TestBed.inject(AuthService)).toBe(auth);
	});
});
