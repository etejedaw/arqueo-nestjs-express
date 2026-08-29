import { validate } from "class-validator";

import {
	IsCalendarDate,
	isCalendarDate
} from "../../../src/transactions/decorators/is-calendar-date.decorator";

class DatedInput {
	@IsCalendarDate() readonly date: unknown;

	constructor(date: unknown) {
		this.date = date;
	}
}

describe("IsCalendarDate", () => {
	it.each([
		"2026-09-03",
		"2024-02-29",
		"2000-02-29",
		"2026-12-31",
		"2026-01-01",
		"0001-01-01",
		"0999-12-31",
		"9999-12-31"
	])("accepts %p", value => {
		expect(isCalendarDate(value)).toBe(true);
	});

	it.each([
		"2026-02-29",
		"1900-02-29",
		"2026-04-31",
		"2026-13-01",
		"2026-00-10",
		"2026-01-00",
		"2026-01-32",
		"0000-01-01",
		"2026-9-3",
		"20260903",
		"2026/09/03",
		"03-09-2026",
		"2026-09-03T00:00:00",
		"2026-09-03T00:00:00.000Z",
		" 2026-09-03",
		"2026-09-03 ",
		"+02026-09-03",
		"２０２６-09-03",
		""
	])("rejects %p", value => {
		expect(isCalendarDate(value)).toBe(false);
	});

	it.each([
		null,
		undefined,
		20260903,
		new Date("2026-09-03"),
		["2026-09-03"]
	])("rejects the non string %p", value => {
		expect(isCalendarDate(value)).toBe(false);
	});

	it("reports the isCalendarDate constraint", async () => {
		const [error] = await validate(new DatedInput("2026-02-30"));

		expect(error.property).toBe("date");
		expect(Object.keys(error.constraints ?? {})).toEqual([
			"isCalendarDate"
		]);
	});

	it("passes a valid date", async () => {
		await expect(validate(new DatedInput("2026-09-03"))).resolves.toEqual(
			[]
		);
	});
});
