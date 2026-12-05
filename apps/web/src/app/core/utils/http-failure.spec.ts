import { HttpErrorResponse } from "@angular/common/http";

import { reportHttpFailure } from "./http-failure";

describe("reportHttpFailure", () => {
	const toast = { error: vi.fn() };

	beforeEach(() => {
		toast.error.mockReset();
	});

	it("shows the Spanish message of the code", () => {
		reportHttpFailure(
			toast,
			new HttpErrorResponse({
				status: 404,
				error: {
					statusCode: 404,
					code: "SECTION_NOT_FOUND",
					message: "The section does not exist"
				}
			}),
			"No se pudo cargar la sección."
		);

		expect(toast.error).toHaveBeenCalledWith("La sección no existe.");
	});

	it("uses the screen's message when the API did not explain the failure", () => {
		reportHttpFailure(
			toast,
			new HttpErrorResponse({ status: 502, error: null }),
			"No se pudo cargar la sección."
		);

		expect(toast.error).toHaveBeenCalledWith(
			"No se pudo cargar la sección."
		);
	});

	it.each([409, 422, 429])(
		"stays quiet on a %i because the error interceptor already warned",
		status => {
			reportHttpFailure(
				toast,
				new HttpErrorResponse({ status }),
				"No se pudo guardar."
			);

			expect(toast.error).not.toHaveBeenCalled();
		}
	);

	it("ignores errors that did not come from HTTP", () => {
		reportHttpFailure(toast, new Error("boom"), "No se pudo guardar.");

		expect(toast.error).not.toHaveBeenCalled();
	});
});
