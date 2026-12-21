import {
	adjustmentAmountError,
	createBody,
	initialAdjustmentModel,
	signedAmount,
	updateBody
} from "./adjustment-form";

const discount = {
	id: "a-discount",
	description: "Devolución",
	amount: -15000,
	sortOrder: 1
};

describe("adjustment form", () => {
	it("splits a signed amount into its size and its direction", () => {
		expect(initialAdjustmentModel(discount)).toEqual({
			amount: "15.000",
			direction: "subtract",
			description: "Devolución"
		});
	});

	it.each([
		["", null],
		["90.000", null],
		["0", "El monto tiene que ser mayor que 0."],
		["-5000", "Escribe el monto sin signo y elige abajo si suma o resta."],
		["12,5", "Escribe un monto entero en pesos, sin decimales."]
	])("explains what is wrong with the amount %j", (text, message) => {
		expect(adjustmentAmountError(text)).toBe(message);
	});

	it("builds the signed amount from the direction", () => {
		const model = {
			amount: "90.000",
			direction: "subtract" as const,
			description: " Abono "
		};

		expect(signedAmount(model)).toBe(-90000);
		expect(createBody(model, "c-1")).toEqual({
			contactId: "c-1",
			description: "Abono",
			amount: -90000
		});
	});

	it("sends only what changed", () => {
		const model = initialAdjustmentModel(discount);

		expect(updateBody(model, discount)).toEqual({});
		expect(updateBody({ ...model, direction: "add" }, discount)).toEqual({
			amount: 15000
		});
		expect(
			updateBody({ ...model, description: "Abono" }, discount)
		).toEqual({ description: "Abono" });
	});
});
