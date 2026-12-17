import { shownError } from "./field-error";

describe("shownError", () => {
	it("hides the error until the field is touched", () => {
		expect(
			shownError({
				touched: () => false,
				errors: () => [{ message: "Escribe una descripción." }]
			})
		).toBe("");
	});

	it("shows the first error of a touched field", () => {
		expect(
			shownError({
				touched: () => true,
				errors: () => [{ message: "Primero" }, { message: "Segundo" }]
			})
		).toBe("Primero");
		expect(shownError({ touched: () => true, errors: () => [] })).toBe("");
	});
});
