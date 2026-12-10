import {
	clampDate,
	formatCalendarDayLabel,
	formatDateDisplay,
	formatDateValue,
	formatMonthLabel,
	moveToMonth,
	parseDateValue
} from "./date-picker-value";

describe("date picker values", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("parses a calendar day written as YYYY-MM-DD", () => {
		expect(parseDateValue("2026-12-08")).toEqual(new Date(2026, 11, 8));
	});

	it.each(["", "2026-02-30", "2026-13-01", "8/12/2026", null, undefined])(
		"rejects %s",
		value => {
			expect(parseDateValue(value)).toBeNull();
		}
	);

	it("writes the value back as YYYY-MM-DD", () => {
		expect(formatDateValue(new Date(2026, 0, 5))).toBe("2026-01-05");
	});

	it("shows dates and months in Spanish", () => {
		expect(formatDateDisplay(new Date(2026, 11, 8))).toBe("8 dic 2026");
		expect(formatMonthLabel(new Date(2026, 11, 8))).toBe(
			"Diciembre de 2026"
		);
	});

	it("names today in the label of its calendar day", () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(2026, 11, 8, 10));

		expect(formatCalendarDayLabel(new Date(2026, 11, 8))).toBe(
			"martes, 8 de diciembre de 2026, hoy"
		);
		expect(formatCalendarDayLabel(new Date(2026, 11, 9))).toBe(
			"miércoles, 9 de diciembre de 2026"
		);
	});

	it("keeps the day inside the bounds and inside the target month", () => {
		const min = new Date(2026, 0, 10);
		const max = new Date(2026, 0, 20);

		expect(clampDate(new Date(2026, 0, 1), min, max)).toEqual(min);
		expect(clampDate(new Date(2026, 0, 31), min, max)).toEqual(max);
		expect(moveToMonth(new Date(2026, 0, 31), 2026, 1)).toEqual(
			new Date(2026, 1, 28)
		);
	});
});
