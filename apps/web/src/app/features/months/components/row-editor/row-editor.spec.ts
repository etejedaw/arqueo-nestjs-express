import "@testing-library/jest-dom/vitest";

import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { render, screen, waitFor, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";
import { NgpDialogRef } from "ng-primitives/dialog";

import { provideAppLocale } from "../../../../core/locale/app-locale";
import { type Contact, type Transaction } from "../../../../core/models";
import {
	contactFixture,
	rowFixture,
	sectionFixture
} from "../../testing/month-fixtures";
import { RowEditor } from "./row-editor";
import { type RowEditorData } from "./row-editor.model";

const home = sectionFixture({ shareValue: 50, recurringByDefault: true });
const work = sectionFixture({ id: "s-work", name: "Trabajo", type: "income" });
const prici: Contact = contactFixture();
const juan: Contact = contactFixture({ id: "c-juan", name: "Juan" });
const ripley: Transaction = rowFixture({
	description: "Ripley",
	series: { id: "series", kind: "installment", endedAt: null },
	installment: { number: 3, total: 8 },
	debtor: { contactId: "c-prici", amount: 210000, sectionId: "s-work" }
});
const REST_PICKER = "Contacto al que va el resto";
const OWNER_PICKER = "Contacto que me debe mi parte";
const DEBTOR_PICKER = "Contacto que devuelve parte de la cuota";
const DEBTOR_SWITCH = "Alguien me devuelve parte de la cuota";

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

	async function renderEditor(
		row: Transaction | null,
		{ sections = [work, home], contacts = [prici, juan] } = {}
	) {
		close = vi.fn();
		const data: RowEditorData = {
			month: { year: 2026, month: 12 },
			sections,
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
		const httpTesting = TestBed.inject(HttpTestingController);
		httpTesting.expectOne("/v1/contacts?scope=all").flush(contacts);
		return httpTesting;
	}

	async function pickerOf(name: string) {
		return within(await screen.findByRole("radiogroup", { name }));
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

	it("shows whose rest the row inherits and replaces it only in this row", async () => {
		const user = userEvent.setup();
		const httpTesting = await renderEditor(rowFixture(), {
			sections: [work, { ...home, defaultContactId: "c-prici" }]
		});

		const rest = await pickerOf(REST_PICKER);
		expect(
			rest.getByRole("radio", { name: "Prici, como la sección" })
		).toHaveAttribute("aria-checked", "true");
		expect(
			rest.queryByRole("radio", { name: "Prici" })
		).not.toBeInTheDocument();
		await user.click(rest.getByRole("radio", { name: "Juan" }));
		await user.click(
			(await pickerOf(OWNER_PICKER)).getByRole("radio", { name: "Prici" })
		);
		await user.click(
			screen.getByRole("button", { name: "Guardar cambios" })
		);

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/transactions/t-rent?scope=this"
		);
		expect(request.request.body).toEqual({
			contactId: "c-prici",
			splitContactId: "c-juan"
		});
		request.flush({ ...rowFixture(), propagation: null });
	});

	it("does not ask for the rest when my share is all of it or the row is an income", async () => {
		const user = userEvent.setup();
		await renderEditor(null);

		expect(
			await screen.findByRole("radiogroup", { name: REST_PICKER })
		).toBeInTheDocument();
		await user.click(screen.getByRole("radio", { name: "Porcentaje" }));
		await user.type(screen.getByLabelText("Mi porcentaje"), "100");
		expect(
			screen.queryByRole("radiogroup", { name: REST_PICKER })
		).not.toBeInTheDocument();
		await user.clear(screen.getByLabelText("Mi porcentaje"));
		await user.type(screen.getByLabelText("Mi porcentaje"), "40");
		await user.click(screen.getByRole("radio", { name: "Trabajo" }));
		expect(
			screen.queryByRole("radiogroup", { name: REST_PICKER })
		).not.toBeInTheDocument();
	});

	it("drops the contact of the rest when the row moves to an income section", async () => {
		const user = userEvent.setup();
		const httpTesting = await renderEditor(
			rowFixture({ splitContactId: "c-juan" })
		);

		await user.click(screen.getByRole("radio", { name: "Trabajo" }));
		await user.click(
			screen.getByRole("button", { name: "Guardar cambios" })
		);

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/transactions/t-rent?scope=this"
		);
		expect(request.request.body).toEqual({
			sectionId: "s-work",
			splitContactId: null
		});
		request.flush({ ...rowFixture(), propagation: null });
	});

	it("creates an installment that a contact pays back in part", async () => {
		const user = userEvent.setup();
		const httpTesting = await renderEditor(null);

		expect(
			screen.queryByRole("switch", { name: DEBTOR_SWITCH })
		).not.toBeInTheDocument();
		await user.type(screen.getByLabelText("Monto"), "510000");
		await user.type(screen.getByLabelText("Descripción"), "Ripley");
		await user.click(screen.getByRole("radio", { name: "En cuotas" }));
		await user.type(screen.getByLabelText("Total de cuotas"), "8");
		await user.click(screen.getByRole("switch", { name: DEBTOR_SWITCH }));
		await user.click(screen.getByRole("button", { name: "Agregar" }));

		expect(
			screen.getByText("Elige quién devuelve parte de la cuota.")
		).toBeInTheDocument();
		expect(
			screen.getByText("Escribe un monto entero en pesos, mayor que 0.")
		).toBeInTheDocument();
		expect(
			screen.getByRole("group", { name: "Lo que me devuelven" })
		).toHaveFocus();

		await user.click(
			(await pickerOf(DEBTOR_PICKER)).getByRole("radio", {
				name: "Prici"
			})
		);
		await user.type(
			screen.getByLabelText("Cuánto devuelve de cada cuota"),
			"210.000"
		);
		expect(
			screen.getByText(/Se anota como el ingreso “Ripley Prici”/)
		).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Agregar" }));

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/transactions?scope=this"
		);
		expect(request.request.body).toEqual({
			sectionId: "s-home",
			description: "Ripley",
			amount: 510000,
			installment: { number: 1, total: 8 },
			debtor: {
				contactId: "c-prici",
				amount: 210000,
				sectionId: "s-work"
			}
		});
		request.flush({ ...rowFixture(), propagation: null });
	});

	it("leaves the debtor out when the row stops being an installment", async () => {
		const user = userEvent.setup();
		const httpTesting = await renderEditor(null);

		await user.type(screen.getByLabelText("Monto"), "510000");
		await user.type(screen.getByLabelText("Descripción"), "Ripley");
		await user.click(screen.getByRole("radio", { name: "En cuotas" }));
		await user.click(screen.getByRole("switch", { name: DEBTOR_SWITCH }));
		await user.click(screen.getByRole("radio", { name: "Una vez" }));
		await user.click(screen.getByRole("button", { name: "Agregar" }));

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/transactions?scope=this"
		);
		expect(request.request.body).not.toHaveProperty("debtor");
		request.flush({ ...rowFixture(), propagation: null });
	});

	it("removes the debtor of an installment in the following months too", async () => {
		const user = userEvent.setup();
		const httpTesting = await renderEditor(ripley);

		const debtorSwitch = screen.getByRole("switch", {
			name: DEBTOR_SWITCH
		});
		expect(debtorSwitch).toHaveAttribute("aria-checked", "true");
		await user.click(debtorSwitch);
		await user.click(
			screen.getByRole("radio", { name: "Este y los siguientes" })
		);
		await user.click(
			screen.getByRole("button", { name: "Guardar cambios" })
		);

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/transactions/t-rent?scope=following"
		);
		expect(request.request.body).toEqual({ debtor: null });
		request.flush({ ...rowFixture(), propagation: null });
	});

	it("saves other changes when the month has no row of what the debtor pays back", async () => {
		const user = userEvent.setup();
		const httpTesting = await renderEditor({
			...ripley,
			debtor: { contactId: "c-prici", amount: 210000, sectionId: null }
		});

		await user.type(screen.getByLabelText("Notas"), "Sin interés");
		await user.click(
			screen.getByRole("button", { name: "Guardar cambios" })
		);

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/transactions/t-rent?scope=this"
		);
		expect(request.request.body).toEqual({ notes: "Sin interés" });
		request.flush({ ...rowFixture(), propagation: null });
	});
});
