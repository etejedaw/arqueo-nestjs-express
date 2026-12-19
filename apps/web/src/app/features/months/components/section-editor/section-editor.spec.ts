import "@testing-library/jest-dom/vitest";

import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { render, screen } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";
import { NgpDialogRef } from "ng-primitives/dialog";

import { type Contact, type Section } from "../../../../core/models";
import { contactFixture, sectionFixture } from "../../testing/month-fixtures";
import { SectionEditor } from "./section-editor";
import { type SectionEditorData } from "./section-editor.model";

describe("SectionEditor", () => {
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
		section: Section | null,
		contacts: Contact[] = [contactFixture()]
	) {
		close = vi.fn();
		const data: SectionEditorData = {
			month: { year: 2026, month: 12 },
			section,
			type: "expense",
			sections: section ? [section] : []
		};
		await render(SectionEditor, {
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				{ provide: NgpDialogRef, useValue: { data, close } }
			]
		});
		const httpTesting = TestBed.inject(HttpTestingController);
		httpTesting.expectOne("/v1/contacts?scope=all").flush(contacts);
		return httpTesting;
	}

	const restPicker = { name: "Contacto al que va el resto" };

	it("offers to create apart a section named like one of earlier months", async () => {
		const user = userEvent.setup();
		const httpTesting = await renderEditor(null);
		httpTesting
			.expectOne("/v1/sections/codes")
			.flush([{ code: "creditos", name: "Créditos" }]);

		await user.type(screen.getByLabelText("Nombre"), "Creditos");
		await user.click(screen.getByRole("radio", { name: "Crear aparte" }));
		await user.click(screen.getByRole("radio", { name: "Ingreso" }));
		await user.click(screen.getByRole("button", { name: "Crear sección" }));

		const request = httpTesting.expectOne("/v1/periods/2026/12/sections");
		expect(request.request.body).toEqual({
			name: "Creditos",
			type: "income",
			shareType: "percent",
			shareValue: 100,
			countsInTotal: true,
			recurringByDefault: false,
			sortOrder: 0,
			connect: false
		});
		request.flush(sectionFixture());
		expect(close).toHaveBeenCalledExactlyOnceWith({ changed: true });
	});

	it("asks for a name before creating", async () => {
		const user = userEvent.setup();
		const httpTesting = await renderEditor(null);
		httpTesting.expectOne("/v1/sections/codes").flush([]);

		await user.click(screen.getByRole("button", { name: "Crear sección" }));

		expect(
			screen.getByText("Escribe el nombre de la sección.")
		).toBeInTheDocument();
		expect(screen.getByLabelText("Nombre")).toHaveFocus();
	});

	it("edits a section without changing its type and sends only the changes", async () => {
		const user = userEvent.setup();
		const httpTesting = await renderEditor(
			sectionFixture({ recurringByDefault: false })
		);

		expect(
			screen.getByRole("dialog", { name: "Editar Hogar" })
		).toBeInTheDocument();
		expect(
			screen.getByText("El tipo se elige al crearla y no se cambia.")
		).toBeInTheDocument();
		expect(
			screen.queryByRole("radio", { name: "Ingreso" })
		).not.toBeInTheDocument();
		await user.click(
			screen.getByRole("switch", { name: "Las filas nuevas se repiten" })
		);
		await user.click(
			screen.getByRole("button", { name: "Guardar cambios" })
		);

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/sections/s-home"
		);
		expect(request.request.method).toBe("PATCH");
		expect(request.request.body).toEqual({ recurringByDefault: true });
		request.flush(sectionFixture({ recurringByDefault: true }));
		expect(close).toHaveBeenCalledExactlyOnceWith({ changed: true });
	});

	it("offers a contact for the rest once my share is not all of it", async () => {
		const user = userEvent.setup();
		const httpTesting = await renderEditor(sectionFixture());

		expect(
			screen.queryByRole("radiogroup", restPicker)
		).not.toBeInTheDocument();
		const share = screen.getByLabelText("Mi porcentaje");
		await user.clear(share);
		await user.type(share, "50");
		await user.click(await screen.findByRole("radio", { name: "Prici" }));
		await user.click(
			screen.getByRole("button", { name: "Guardar cambios" })
		);

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/sections/s-home"
		);
		expect(request.request.body).toEqual({
			shareType: "percent",
			shareValue: 50,
			defaultContactId: "c-prici"
		});
		request.flush(sectionFixture());
	});

	it("shows the current contact even when it is deactivated, but no other deactivated one", async () => {
		await renderEditor(sectionFixture({ defaultContactId: "c-prici" }), [
			contactFixture({ deletedAt: "2026-12-02T12:00:00.000Z" }),
			contactFixture({
				id: "c-old",
				name: "Pedro",
				deletedAt: "2026-12-02T12:00:00.000Z"
			}),
			contactFixture({ id: "c-juan", name: "Juan" })
		]);

		expect(
			await screen.findByRole("radio", { name: "Prici (desactivado)" })
		).toHaveAttribute("aria-checked", "true");
		expect(screen.getByRole("radio", { name: "Juan" })).toBeInTheDocument();
		expect(screen.queryByText(/Pedro/)).not.toBeInTheDocument();
	});

	it("stays open and reloads the contacts when the chosen one was deactivated elsewhere", async () => {
		const user = userEvent.setup();
		const httpTesting = await renderEditor(
			sectionFixture({ shareValue: 50 })
		);

		await user.click(await screen.findByRole("radio", { name: "Prici" }));
		await user.click(
			screen.getByRole("button", { name: "Guardar cambios" })
		);
		httpTesting.expectOne("/v1/periods/2026/12/sections/s-home").flush(
			{
				statusCode: 404,
				code: "CONTACT_NOT_FOUND",
				message: "The contact does not exist"
			},
			{ status: 404, statusText: "Not Found" }
		);
		TestBed.tick();
		httpTesting
			.expectOne("/v1/contacts?scope=all")
			.flush([contactFixture({ deletedAt: "2026-12-02T12:00:00.000Z" })]);

		expect(
			await screen.findByRole("radio", { name: "Prici (desactivado)" })
		).toBeInTheDocument();
		expect(close).not.toHaveBeenCalled();
	});
});
