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

import { type Section } from "../../../../core/models";
import { sectionFixture } from "../../testing/month-fixtures";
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

	async function renderEditor(section: Section | null) {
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
		return TestBed.inject(HttpTestingController);
	}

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
});
