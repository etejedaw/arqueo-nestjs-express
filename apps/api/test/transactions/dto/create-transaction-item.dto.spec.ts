import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { CreateTransactionItemDto } from "../../../src/transactions/dto/create-transaction-item.dto";

const MAX = Number.MAX_SAFE_INTEGER;
const VALID_BODY: Record<string, unknown> = {
	description: "Supermercado",
	amount: 45990,
	date: "2026-09-03"
};

async function failures(body: Record<string, unknown>) {
	const errors = await validate(
		plainToInstance(CreateTransactionItemDto, body),
		{ stopAtFirstError: true }
	);

	return Object.fromEntries(
		errors.map(error => [
			error.property,
			Object.keys(error.constraints ?? {})
		])
	);
}

describe("CreateTransactionItemDto", () => {
	it("accepts the required fields alone", async () => {
		expect(await failures(VALID_BODY)).toEqual({});
	});

	it("accepts a share", async () => {
		expect(
			await failures({ ...VALID_BODY, shareType: "fixed", shareValue: 0 })
		).toEqual({});
	});

	it.each(["description", "amount", "date"])(
		"answers isNotEmpty when %s is missing or null",
		async field => {
			const { [field]: _omitted, ...rest } = VALID_BODY;

			expect(await failures(rest)).toEqual({ [field]: ["isNotEmpty"] });
			expect(await failures({ ...VALID_BODY, [field]: null })).toEqual({
				[field]: ["isNotEmpty"]
			});
		}
	);

	it.each([
		["description", "a".repeat(201), "maxLength"],
		["description", "...", "matches"],
		["amount", MAX + 1, "max"],
		["amount", -MAX - 1, "min"],
		["amount", 0.5, "isInt"],
		["shareType", "half", "isIn"],
		["shareValue", -1, "min"],
		["date", 20260903, "isString"],
		["date", "2026-02-30", "isCalendarDate"],
		["date", "2026-09-03T10:00:00Z", "isCalendarDate"],
		["date", "03/09/2026", "isCalendarDate"]
	])("rejects %s with %p by %s", async (field, value, constraint) => {
		expect(await failures({ ...VALID_BODY, [field]: value })).toEqual({
			[field]: [constraint]
		});
	});

	it.each(["2024-02-29", "1999-12-31", "2100-01-01"])(
		"accepts the date %p outside the month of the row",
		async date => {
			expect(await failures({ ...VALID_BODY, date })).toEqual({});
		}
	);

	it.each(["sectionId", "paid", "notes", "sortOrder"])(
		"rejects %s through the whitelist",
		async field => {
			const errors = await validate(
				plainToInstance(CreateTransactionItemDto, {
					...VALID_BODY,
					[field]: "x"
				}),
				{ whitelist: true, forbidNonWhitelisted: true }
			);

			expect(errors.map(error => error.property)).toEqual([field]);
		}
	);
});
