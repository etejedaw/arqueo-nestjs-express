import {
	formatAmountText,
	parseAmountText,
	parseCountText
} from "./amount-text";

describe("amount text", () => {
	it.each([
		["650000", 650000],
		["650.000", 650000],
		["$ 1.250.000", 1250000],
		["-15000", -15000],
		["-15.000", -15000],
		["0", 0]
	])("reads %s as %i pesos", (text, value) => {
		expect(parseAmountText(text)).toBe(value);
	});

	it.each(["", "12,5", "12.5", "1.2345", "abc", "--5", "9007199254740993"])(
		"rejects %s",
		text => {
			expect(parseAmountText(text)).toBeNull();
		}
	);

	it("reads whole counts without signs", () => {
		expect(parseCountText(" 12 ")).toBe(12);
		expect(parseCountText("-1")).toBeNull();
		expect(parseCountText("1.5")).toBeNull();
	});

	it("groups thousands with dots so the text reads back as the same amount", () => {
		for (const value of [0, 999, 6390, 650000, -1250000, 312430]) {
			expect(parseAmountText(formatAmountText(value))).toBe(value);
		}
		expect(formatAmountText(650000)).toBe("650.000");
		expect(formatAmountText(-1250000)).toBe("-1.250.000");
		expect(formatAmountText(999)).toBe("999");
	});
});
