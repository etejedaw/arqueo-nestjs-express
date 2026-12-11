import { shareBody, shareValueError } from "./share-choice";

describe("share choice", () => {
	it("sends no share when the default applies", () => {
		expect(shareBody(null, "50")).toEqual({
			shareType: null,
			shareValue: null
		});
		expect(shareValueError(null, "")).toBeNull();
	});

	it("sends the chosen type with its whole value", () => {
		expect(shareBody("percent", "50")).toEqual({
			shareType: "percent",
			shareValue: 50
		});
		expect(shareBody("fixed", "150000")).toEqual({
			shareType: "fixed",
			shareValue: 150000
		});
	});

	it("explains a missing or invalid value", () => {
		expect(shareValueError("percent", "")).toBe(
			"Escribe un porcentaje entero, de 0 a 100."
		);
		expect(shareValueError("percent", "120")).toBe(
			"El porcentaje va de 0 a 100."
		);
		expect(shareValueError("fixed", "-5")).toBe(
			"Escribe un monto entero en pesos."
		);
		expect(shareValueError("fixed", "150000")).toBeNull();
	});
});
