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

import { sectionFixture } from "../../testing/month-fixtures";
import { DeleteSectionDialog } from "./delete-section-dialog";
import { type DeleteSectionData } from "./delete-section-dialog.model";

describe("DeleteSectionDialog", () => {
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

	async function renderDialog(rowCount: number) {
		close = vi.fn();
		const data: DeleteSectionData = {
			month: { year: 2026, month: 12 },
			section: sectionFixture(),
			rowCount
		};
		await render(DeleteSectionDialog, {
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				{ provide: NgpDialogRef, useValue: { data, close } }
			]
		});
		return TestBed.inject(HttpTestingController);
	}

	it("confirms with a danger dialog and deletes the empty section", async () => {
		const user = userEvent.setup();
		const httpTesting = await renderDialog(0);

		expect(
			screen.getByRole("dialog", { name: "Eliminar Hogar" })
		).toHaveAccessibleDescription(/Se quita solo de diciembre 2026/);
		await user.click(
			screen.getByRole("button", { name: "Eliminar sección" })
		);

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/sections/s-home"
		);
		expect(request.request.method).toBe("DELETE");
		request.flush(null, { status: 204, statusText: "No Content" });
		expect(close).toHaveBeenCalledExactlyOnceWith({ deleted: true });
	});

	it("explains that the section has to be emptied when the API says it has rows", async () => {
		const user = userEvent.setup();
		const httpTesting = await renderDialog(0);

		await user.click(
			screen.getByRole("button", { name: "Eliminar sección" })
		);
		httpTesting.expectOne("/v1/periods/2026/12/sections/s-home").flush(
			{
				statusCode: 409,
				code: "SECTION_NOT_EMPTY",
				message: "The section has rows"
			},
			{ status: 409, statusText: "Conflict" }
		);

		await waitFor(() =>
			expect(
				screen.getByRole("dialog", { name: "Eliminar Hogar" })
			).toHaveAccessibleDescription(/Hay que vaciarla primero/)
		);
		expect(
			screen.queryByRole("button", { name: "Eliminar sección" })
		).not.toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Entendido" }));
		expect(close).toHaveBeenCalledExactlyOnceWith({ deleted: false });
	});
});
