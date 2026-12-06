import "@testing-library/jest-dom/vitest";

import { Location } from "@angular/common";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { render, screen } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { Forbidden } from "./forbidden";
import { NotFound } from "./not-found";

describe("ErrorPage", () => {
	const historyLength = vi.spyOn(window.history, "length", "get");

	async function renderPage(page: typeof NotFound | typeof Forbidden) {
		await render(page, { providers: [provideRouter([])] });
		const back = vi
			.spyOn(TestBed.inject(Location), "back")
			.mockImplementation(() => undefined);
		const navigate = vi
			.spyOn(TestBed.inject(Router), "navigateByUrl")
			.mockResolvedValue(true);
		return { back, navigate };
	}

	beforeEach(() => {
		historyLength.mockReturnValue(5);
	});

	afterAll(() => {
		historyLength.mockRestore();
	});

	it("titles the 404 page in Spanish and links home", async () => {
		await renderPage(NotFound);

		expect(
			screen.getByRole("heading", {
				level: 1,
				name: "Página no encontrada"
			})
		).toBeInTheDocument();
		expect(
			screen.getByRole("region", { name: "Página no encontrada" })
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: /ir al inicio/i })
		).toHaveAttribute("href", "/");
	});

	it("titles the 403 page in Spanish", async () => {
		await renderPage(Forbidden);

		expect(
			screen.getByRole("heading", { level: 1, name: "No tienes acceso" })
		).toBeInTheDocument();
	});

	it.each([NotFound, Forbidden])(
		"does not leave a native tooltip on %o",
		async page => {
			await renderPage(page);

			expect(document.body.querySelector("[title]")).toBeNull();
		}
	);

	it("goes back when there is history", async () => {
		const user = userEvent.setup();
		const { back, navigate } = await renderPage(NotFound);

		await user.click(screen.getByRole("button", { name: /volver/i }));

		expect(back).toHaveBeenCalledTimes(1);
		expect(navigate).not.toHaveBeenCalled();
	});

	it("goes home when the page was opened directly", async () => {
		const user = userEvent.setup();
		historyLength.mockReturnValue(1);
		const { back, navigate } = await renderPage(NotFound);

		await user.click(screen.getByRole("button", { name: /volver/i }));

		expect(back).not.toHaveBeenCalled();
		expect(navigate).toHaveBeenCalledWith("/");
	});
});
