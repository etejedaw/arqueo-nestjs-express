import {
	compareMonths,
	currentMonth,
	defaultDayIn,
	isSameMonth,
	monthContactsPath,
	monthLabel,
	monthName,
	monthPath,
	nextMonth,
	parseMonth,
	shortMonthLabel,
	todayInSantiago
} from "./month-calendar";

describe("month calendar", () => {
	it("names a month in Spanish", () => {
		const december = { year: 2026, month: 12 };

		expect(monthName(december)).toBe("diciembre");
		expect(monthLabel(december)).toBe("Diciembre 2026");
		expect(shortMonthLabel(december)).toBe("Dic");
		expect(shortMonthLabel({ year: 2026, month: 9 })).toBe("Sep");
	});

	it("takes the current month from the clock of Santiago, not the local one", () => {
		expect(currentMonth(new Date("2027-01-01T02:30:00Z"))).toEqual({
			year: 2026,
			month: 12
		});
		expect(currentMonth(new Date("2027-01-01T03:30:00Z"))).toEqual({
			year: 2027,
			month: 1
		});
	});

	it("reads today in Santiago", () => {
		expect(todayInSantiago(new Date("2026-07-01T03:59:00Z"))).toEqual({
			year: 2026,
			month: 6,
			day: 30
		});
	});

	it("defaults a day of the month to today in Santiago, or to the first day in another month", () => {
		const now = new Date("2026-12-09T02:00:00Z");

		expect(defaultDayIn({ year: 2026, month: 12 }, now)).toBe("2026-12-08");
		expect(defaultDayIn({ year: 2027, month: 3 }, now)).toBe("2027-03-01");
	});

	it("moves to the next month across the year", () => {
		expect(nextMonth({ year: 2026, month: 11 })).toEqual({
			year: 2026,
			month: 12
		});
		expect(nextMonth({ year: 2026, month: 12 })).toEqual({
			year: 2027,
			month: 1
		});
	});

	it("orders and compares months", () => {
		expect(
			compareMonths({ year: 2026, month: 12 }, { year: 2027, month: 1 })
		).toBeLessThan(0);
		expect(
			isSameMonth({ year: 2026, month: 12 }, { year: 2026, month: 12 })
		).toBe(true);
	});

	it("builds the path of a month", () => {
		expect(monthPath({ year: 2026, month: 3 })).toBe("/months/2026/3");
	});

	it("reads a month from the route parameters", () => {
		expect(parseMonth("2026", "12")).toEqual({ year: 2026, month: 12 });
		expect(parseMonth("2026", "03")).toEqual({ year: 2026, month: 3 });
	});

	it.each([
		["1999", "12"],
		["2101", "1"],
		["2026", "0"],
		["2026", "13"],
		["2026", "1.5"],
		["0x7ea", "1"],
		["2026", "abc"],
		[null, "1"]
	])("rejects year %s and month %s", (year, month) => {
		expect(parseMonth(year, month)).toBeNull();
	});

	it("builds the path of the contacts of a month", () => {
		expect(monthContactsPath({ year: 2026, month: 12 })).toBe(
			"/months/2026/12/contacts"
		);
	});
});
