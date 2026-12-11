import "@testing-library/jest-dom/vitest";

import { render, screen } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { MissingMonth } from "./missing-month";

describe("MissingMonth", () => {
	async function renderMissing(creating = false) {
		const create = vi.fn();
		await render(MissingMonth, {
			inputs: { month: { year: 2026, month: 12 }, creating },
			on: { create }
		});
		return create;
	}

	it("says the month does not exist and what creating it copies", async () => {
		await renderMissing();

		expect(
			screen.getByRole("heading", {
				name: "Diciembre 2026 todavía no existe"
			})
		).toBeInTheDocument();
		expect(
			screen.getByText(/se copian las secciones del mes anterior/)
		).toBeInTheDocument();
	});

	it("creates the month once", async () => {
		const user = userEvent.setup();
		const create = await renderMissing();

		await user.click(
			screen.getByRole("button", { name: "Crear diciembre 2026" })
		);

		expect(create).toHaveBeenCalledOnce();
	});

	it("shows the progress and ignores clicks while creating", async () => {
		const user = userEvent.setup();
		const create = await renderMissing(true);

		const button = screen.getByRole("button", {
			name: "Creando diciembre 2026…"
		});
		expect(button).toHaveAttribute("aria-busy", "true");
		await user.click(button);

		expect(create).not.toHaveBeenCalled();
	});
});
