import { provideAppLocale } from "../../core/locale/app-locale";
import { formatMoney, formatPercentOfIncome, formatSignedMoney } from "./money";

describe("money formatting", () => {
	beforeAll(() => {
		provideAppLocale();
	});

	it("formats Chilean pesos without decimals and with dots", () => {
		expect(formatMoney(2935000)).toBe("$2.935.000");
		expect(formatMoney(0)).toBe("$0");
	});

	it("signs income as entering and expenses as leaving", () => {
		expect(formatSignedMoney(2935000, "income")).toBe("+$2.935.000");
		expect(formatSignedMoney(1343970, "expense")).toBe("−$1.343.970");
		expect(formatSignedMoney(0, "expense")).toBe("$0");
	});

	it("flips the sign of negative totals", () => {
		expect(formatSignedMoney(-5000, "income")).toBe("−$5.000");
		expect(formatSignedMoney(-5000, "expense")).toBe("+$5.000");
	});

	it("shows the percent of income as the API rounds it", () => {
		expect(formatPercentOfIncome(18.3)).toBe("18,3%");
		expect(formatPercentOfIncome(54)).toBe("54%");
		expect(formatPercentOfIncome(0)).toBe("0%");
	});

	it("shows <1% for a share above zero and below one", () => {
		expect(formatPercentOfIncome(0.2)).toBe("<1%");
		expect(formatPercentOfIncome(1)).toBe("1%");
	});
});
