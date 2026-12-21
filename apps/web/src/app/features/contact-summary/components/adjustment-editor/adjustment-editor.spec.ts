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
import { type ContactSummaryAdjustment } from "../../../../core/models";
import { ToastService } from "../../../../core/services/toast";
import {
	PRICI_ID,
	summaryFixture
} from "../../testing/contact-summary-fixtures";
import { AdjustmentEditor } from "./adjustment-editor";
import { type AdjustmentEditorData } from "./adjustment-editor.model";

const ADJUSTMENTS_URL = "/v1/periods/2026/12/adjustments";

describe("AdjustmentEditor", () => {
	let httpTesting: HttpTestingController;
	let close: ReturnType<typeof vi.fn>;
	let toast: { error: ReturnType<typeof vi.fn> };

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
		httpTesting.verify();
		vi.unstubAllGlobals();
	});

	async function renderEditor(
		adjustment: ContactSummaryAdjustment | null = null
	) {
		close = vi.fn();
		toast = { error: vi.fn() };
		const data: AdjustmentEditorData = {
			month: { year: 2026, month: 12 },
			contact: summaryFixture().contact,
			adjustment
		};
		await render(AdjustmentEditor, {
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideAppLocale(),
				{ provide: ToastService, useValue: toast },
				{ provide: NgpDialogRef, useValue: { data, close } }
			]
		});
		httpTesting = TestBed.inject(HttpTestingController);
		return userEvent.setup();
	}

	const credit = summaryFixture().adjustments.lines[0];

	function failNotFound(url: string, code: string) {
		httpTesting
			.expectOne(url)
			.flush(
				{ statusCode: 404, code, message: "Not found" },
				{ status: 404, statusText: "Not Found" }
			);
	}

	it("explains every missing field and focuses the first one", async () => {
		const user = await renderEditor();

		await user.click(screen.getByRole("button", { name: "Agregar" }));

		expect(screen.getByText("Escribe el monto.")).toBeInTheDocument();
		expect(
			screen.getByText("Escribe una descripción.")
		).toBeInTheDocument();
		expect(screen.getByLabelText("Monto")).toHaveFocus();
	});

	it("previews the effect and creates an adjustment that subtracts", async () => {
		const user = await renderEditor();

		await user.type(screen.getByLabelText("Monto"), "15.000");
		expect(
			screen.getByText("+$15.000 en el total de Prici.")
		).toBeInTheDocument();
		await user.click(screen.getByRole("radio", { name: "Resta (−)" }));
		expect(
			screen.getByText("−$15.000 en el total de Prici.")
		).toBeInTheDocument();
		await user.type(screen.getByLabelText("Descripción"), "Devolución");
		await user.dblClick(screen.getByRole("button", { name: "Agregar" }));

		const request = httpTesting.expectOne(ADJUSTMENTS_URL);
		expect(request.request.body).toEqual({
			contactId: PRICI_ID,
			description: "Devolución",
			amount: -15000
		});
		expect(close).not.toHaveBeenCalled();
		request.flush({}, { status: 201, statusText: "Created" });
		expect(close).toHaveBeenCalledExactlyOnceWith({ changed: true });
	});

	it("closes without a request when nothing changed", async () => {
		const user = await renderEditor(credit);

		await user.click(
			screen.getByRole("button", { name: "Guardar cambios" })
		);

		expect(close).toHaveBeenCalledExactlyOnceWith({ changed: false });
	});

	it("asks before deleting, with the focus on the confirmation", async () => {
		const user = await renderEditor(credit);

		await user.click(screen.getByRole("button", { name: "Eliminar" }));
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"¿Eliminar este ajuste?"
		);
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Sí, eliminar ajuste" })
			).toHaveFocus()
		);
		await user.keyboard("{Enter}");

		const request = httpTesting.expectOne(`${ADJUSTMENTS_URL}/a-credit`);
		expect(request.request.method).toBe("DELETE");
		request.flush(null, { status: 204, statusText: "No Content" });
		expect(close).toHaveBeenCalledExactlyOnceWith({ changed: true });
	});

	it("stays open with what was written when the server fails", async () => {
		const user = await renderEditor(credit);

		await user.clear(screen.getByLabelText("Descripción"));
		await user.type(screen.getByLabelText("Descripción"), "Abono");
		await user.click(
			screen.getByRole("button", { name: "Guardar cambios" })
		);
		const request = httpTesting.expectOne(`${ADJUSTMENTS_URL}/a-credit`);
		expect(request.request.body).toEqual({ description: "Abono" });
		request.flush(null, { status: 500, statusText: "Error" });

		expect(toast.error).toHaveBeenCalledExactlyOnceWith(
			"No se pudo guardar el ajuste. Inténtalo de nuevo."
		);
		expect(close).not.toHaveBeenCalled();
		expect(screen.getByLabelText("Descripción")).toHaveValue("Abono");
	});

	it("closes and refreshes when the adjustment is already gone", async () => {
		const user = await renderEditor(credit);

		await user.click(screen.getByRole("radio", { name: "Resta (−)" }));
		await user.click(
			screen.getByRole("button", { name: "Guardar cambios" })
		);
		failNotFound(`${ADJUSTMENTS_URL}/a-credit`, "ADJUSTMENT_NOT_FOUND");

		expect(toast.error).toHaveBeenCalledExactlyOnceWith(
			"El ajuste ya no existe."
		);
		expect(close).toHaveBeenCalledExactlyOnceWith({ changed: true });
	});

	it("explains that a deactivated contact takes no new adjustments", async () => {
		const user = await renderEditor();

		await user.type(screen.getByLabelText("Monto"), "1000");
		await user.type(screen.getByLabelText("Descripción"), "Abono");
		await user.click(screen.getByRole("button", { name: "Agregar" }));
		failNotFound(ADJUSTMENTS_URL, "CONTACT_NOT_FOUND");

		expect(toast.error).toHaveBeenCalledExactlyOnceWith(
			expect.stringContaining("El contacto está desactivado")
		);
		expect(close).toHaveBeenCalledExactlyOnceWith({ changed: true });
	});
});
