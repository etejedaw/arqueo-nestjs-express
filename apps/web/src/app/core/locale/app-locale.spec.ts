import { CurrencyPipe, DatePipe, DecimalPipe } from "@angular/common";
import { TestBed } from "@angular/core/testing";

import { provideAppLocale } from "./app-locale";

describe("provideAppLocale", () => {
	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideAppLocale(), CurrencyPipe, DecimalPipe, DatePipe]
		});
	});

	it("formats amounts as Chilean pesos without decimals", () => {
		const currency = TestBed.inject(CurrencyPipe);

		expect(currency.transform(2000000)).toBe("$2.000.000");
		expect(currency.transform(1999.6)).toBe("$2.000");
		expect(currency.transform(-15000)).toBe("$-15.000");
	});

	it("groups thousands with a dot", () => {
		expect(TestBed.inject(DecimalPipe).transform(1234567)).toBe(
			"1.234.567"
		);
	});

	it("names months in Spanish", () => {
		expect(
			TestBed.inject(DatePipe).transform(new Date(2026, 11, 25), "MMMM y")
		).toBe("diciembre 2026");
	});
});
