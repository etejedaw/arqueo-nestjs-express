import "@testing-library/jest-dom/vitest";

import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { render, screen, waitFor } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";
import { NgpDialogRef } from "ng-primitives/dialog";

import { provideAppLocale } from "../../../../core/locale/app-locale";
import { type Transaction } from "../../../../core/models";
import { rowFixture, sectionFixture } from "../../testing/month-fixtures";
import { RowEditor } from "./row-editor";
import { type RowEditorData } from "./row-editor.model";

const home = sectionFixture({ shareValue: 50, recurringByDefault: true });
const work = sectionFixture({ id: "s-work", name: "Trabajo", type: "income" });

describe("RowEditor", () => {
	let close: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({
				matches: false,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn()
			}))
		);
	});

	afterEach(() => {
		TestBed.inject(HttpTestingController).verify();
		vi.unstubAllGlobals();
	});

	async function renderEditor(row: Transaction | null) {
		close = vi.fn();
		const data: RowEditorData = {
			month: { year: 2026, month: 12 },
			sections: [work, home],
			row,
			sectionId: null
		};
		await render(RowEditor, {
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideAppLocale(),
				{ provide: NgpDialogRef, useValue: { data, close } }
			]
		});
		return TestBed.inject(HttpTestingController);
	}

	it("groups the sections by type and shows the section's share in the share control", async () => {
		await renderEditor(null);

		expect(
			screen.getByRole("radiogroup", { name: "Secciones de egreso" })
		).toHaveTextContent("Hogar");
		expect(
			screen.getByRole("radiogroup", { name: "Secciones de ingreso" })
		).toHaveTextContent("Trabajo");
		expect(
			screen.getByRole("radio", { name: "La de la sección (50%)" })
		).toHaveAttribute("aria-checked", "true");
		expect(screen.getByLabelText("Monto")).toHaveFocus();
	});

	it("validates in Spanish and does not send an invalid row", async () => {
		const user = userEvent.setup();
		await renderEditor(null);

		await user.type(screen.getByLabelText("Monto"), "12,5");
		await user.type(screen.getByLabelText("Descripción"), "---");
		await user.click(screen.getByRole("radio", { name: "En cuotas" }));
		await user.click(screen.getByRole("button", { name: "Agregar" }));

		expect(
			screen.getByText("Escribe un monto entero en pesos, sin decimales.")
		).toBeInTheDocument();
		expect(
			screen.getByText("Usa al menos una letra o un número.")
		).toBeInTheDocument();
		expect(
			screen.getByText("Escribe cuántas cuotas son en total.")
		).toBeInTheDocument();
		expect(screen.getByLabelText("Monto")).toHaveFocus();
	});

	it("asks for the scope of a change in a series and offers to stop repeating", async () => {
		await renderEditor(
			rowFixture({
				series: { id: "series", kind: "installment", endedAt: null },
				installment: { number: 3, total: 8 }
			})
		);

		expect(
			screen.getByText(/Es la cuota 3 de 8\. ¿El cambio aplica/)
		).toBeInTheDocument();
		expect(
			screen.getByRole("radio", { name: "Solo este mes" })
		).toHaveAttribute("aria-checked", "true");
		expect(
			screen.getByRole("switch", { name: "Cortar las cuotas aquí" })
		).toBeInTheDocument();
		expect(
			screen.getByText("Se borran las cuotas de los meses siguientes.")
		).toBeInTheDocument();
		expect(
			screen.queryByRole("radiogroup", { name: "Repetición" })
		).not.toBeInTheDocument();
	});

	it("closes without a request when nothing changed", async () => {
		const user = userEvent.setup();
		await renderEditor(rowFixture());

		await user.click(
			screen.getByRole("button", { name: "Guardar cambios" })
		);

		expect(close).toHaveBeenCalledExactlyOnceWith({ changed: false });
	});

	it("deletes a row of a series for the following months after confirming", async () => {
		const user = userEvent.setup();
		const httpTesting = await renderEditor(
			rowFixture({
				series: { id: "series", kind: "recurring", endedAt: null }
			})
		);

		await user.click(
			screen.getByRole("radio", { name: "Este y los siguientes" })
		);
		await user.click(screen.getByRole("button", { name: "Eliminar" }));
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"¿Eliminar esta fila y las de los meses siguientes?"
		);
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Sí, eliminar fila" })
			).toHaveFocus()
		);
		await user.keyboard("{Enter}");
		await user.click(screen.getByRole("button", { name: "Eliminando…" }));

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/transactions/t-rent?scope=following"
		);
		expect(request.request.method).toBe("DELETE");
		request.flush(null, { status: 204, statusText: "No Content" });

		expect(close).toHaveBeenCalledExactlyOnceWith({ changed: true });
	});

	it("keeps the amount read-only when the row has items", async () => {
		await renderEditor(
			rowFixture({
				amount: 98050,
				items: [
					{
						id: "i1",
						description: "Jumbo",
						amount: 98050,
						shareType: null,
						shareValue: null,
						myShare: 98050,
						date: "2026-12-08"
					}
				]
			})
		);

		expect(screen.getByLabelText("Monto")).toHaveAttribute("readonly");
		expect(screen.getByLabelText("Monto")).toHaveValue("$98.050");
		expect(screen.getByText("Es la suma de su ítem.")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Editar ítem Jumbo" })
		).toHaveTextContent("8 dic");
	});

	it("goes back to the delete button when the confirmation is dismissed", async () => {
		const user = userEvent.setup();
		await renderEditor(
			rowFixture({
				series: { id: "series", kind: "recurring", endedAt: null }
			})
		);

		expect(
			screen.getByRole("switch", { name: "Dejar de repetir" })
		).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Eliminar" }));
		await user.click(
			await screen.findByRole("button", { name: "No, volver" })
		);

		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Eliminar" })
			).toHaveFocus()
		);
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});
});
