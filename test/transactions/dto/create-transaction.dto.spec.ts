import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { CreateTransactionDto } from "../../../src/transactions/dto/create-transaction.dto";

const MAX = Number.MAX_SAFE_INTEGER;
const VALID_BODY: Record<string, unknown> = {
	sectionId: "c4d5e6f7-a8b9-4c0d-8e1f-2a3b4c5d6e7f",
	description: "Arriendo",
	amount: 950000
};

async function failures(body: Record<string, unknown>) {
	const errors = await validate(plainToInstance(CreateTransactionDto, body), {
		stopAtFirstError: true
	});

	return Object.fromEntries(
		errors.map(error => [
			error.property,
			Object.keys(error.constraints ?? {})
		])
	);
}

describe("CreateTransactionDto", () => {
	it("accepts the required fields alone", async () => {
		expect(await failures(VALID_BODY)).toEqual({});
	});

	it("accepts a full valid body", async () => {
		expect(
			await failures({
				...VALID_BODY,
				shareType: "percent",
				shareValue: 50,
				paid: true,
				notes: "Con boleta",
				sortOrder: 3
			})
		).toEqual({});
	});

	it.each(["sectionId", "description", "amount"])(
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
		["sectionId", "no-es-uuid", "isUuid"],
		["sectionId", 12, "isUuid"],
		["description", 12, "isString"],
		["description", "   ", "isNotEmpty"],
		["description", "!!! ---", "matches"],
		["description", "a".repeat(201), "maxLength"],
		["amount", "950000", "isInt"],
		["amount", 1.5, "isInt"],
		["amount", MAX + 1, "max"],
		["amount", 1e20, "max"],
		["amount", -MAX - 1, "min"],
		["shareType", "half", "isIn"],
		["shareValue", -1, "min"],
		["shareValue", MAX + 1, "max"],
		["shareValue", 2.5, "isInt"],
		["paid", "true", "isBoolean"],
		["paid", null, "isBoolean"],
		["notes", 5, "isString"],
		["notes", "a".repeat(2001), "maxLength"],
		["sortOrder", -1, "min"],
		["sortOrder", 2_147_483_648, "max"],
		["sortOrder", null, "isInt"],
		["recurring", "true", "isBoolean"],
		["recurring", null, "isBoolean"],
		["recurring", 1, "isBoolean"],
		["installment", null, "isInstallment"],
		["installment", { number: 0, total: 8 }, "isInstallment"],
		["installment", { number: 9, total: 8 }, "isInstallment"],
		["installment", "7/8", "isInstallment"]
	])("rejects %s with %p by %s", async (field, value, constraint) => {
		expect(await failures({ ...VALID_BODY, [field]: value })).toEqual({
			[field]: [constraint]
		});
	});

	it.each([
		["description", "a".repeat(200)],
		["description", "Ñandú 🦤"],
		["description", "日本"],
		["amount", MAX],
		["amount", -MAX],
		["amount", 0],
		["shareValue", 0],
		["shareValue", MAX],
		["shareType", null],
		["shareValue", null],
		["notes", null],
		["notes", ""],
		["notes", "a".repeat(2000)],
		["sortOrder", 0],
		["sortOrder", 2_147_483_647]
	])("accepts %s with %p", async (field, value) => {
		expect(await failures({ ...VALID_BODY, [field]: value })).toEqual({});
	});

	it("trims the description and the notes", () => {
		const dto = plainToInstance(CreateTransactionDto, {
			...VALID_BODY,
			description: "  Arriendo  ",
			notes: "  Con boleta \n"
		});

		expect(dto.description).toBe("Arriendo");
		expect(dto.notes).toBe("Con boleta");
	});

	it("measures the description after trimming it", async () => {
		expect(
			await failures({
				...VALID_BODY,
				description: `  ${"a".repeat(200)}  `
			})
		).toEqual({});
	});
});
