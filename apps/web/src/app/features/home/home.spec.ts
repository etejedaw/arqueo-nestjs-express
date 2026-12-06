import "@testing-library/jest-dom/vitest";

import { signal } from "@angular/core";
import { render, screen } from "@testing-library/angular";

import { type User } from "../../core/models";
import { AuthService } from "../../core/services/auth";
import { Home } from "./home";

describe("Home", () => {
	const user = signal<User | null>(null);

	async function renderHome() {
		await render(Home, {
			providers: [{ provide: AuthService, useValue: { user } }]
		});
	}

	beforeEach(() => {
		user.set(null);
	});

	it("greets the user by name", async () => {
		user.set({
			id: "1",
			name: "Ada Lovelace",
			email: "ada@arqueo.local",
			role: "user"
		});
		await renderHome();

		expect(
			screen.getByRole("heading", {
				level: 1,
				name: "Hola, Ada Lovelace"
			})
		).toBeInTheDocument();
	});

	it("greets without a name while the profile is not loaded", async () => {
		await renderHome();

		expect(
			screen.getByRole("heading", { level: 1, name: "Hola" })
		).toBeInTheDocument();
	});

	it("shows an honest empty state for the months, with no actions", async () => {
		await renderHome();

		expect(
			screen.getByRole("heading", {
				level: 2,
				name: "Aquí vas a ver tus meses"
			})
		).toBeInTheDocument();
		expect(screen.queryByRole("button")).not.toBeInTheDocument();
		expect(screen.queryByRole("link")).not.toBeInTheDocument();
	});

	it("does not leave a native tooltip on the empty state", async () => {
		await renderHome();

		expect(document.body.querySelector("[title]")).toBeNull();
	});
});
