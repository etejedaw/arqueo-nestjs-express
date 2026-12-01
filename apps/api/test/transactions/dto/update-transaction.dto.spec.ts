import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { UpdateTransactionDto } from "../../../src/transactions/dto/update-transaction.dto";

async function failingFields(body: Record<string, unknown>) {
	const errors = await validate(plainToInstance(UpdateTransactionDto, body));

	return errors.map(error => error.property);
}

describe("UpdateTransactionDto", () => {
	it("accepts an empty body", async () => {
		expect(await failingFields({})).toEqual([]);
	});

	it("accepts a full valid body", async () => {
		expect(
			await failingFields({
				sectionId: "c4d5e6f7-a8b9-4c0d-8e1f-2a3b4c5d6e7f",
				description: "Arriendo depto",
				amount: -5000,
				shareType: "fixed",
				shareValue: 300000,
				paid: false,
				notes: "Con boleta",
				sortOrder: 1,
				recurring: false,
				installment: { number: 1, total: 12 }
			})
		).toEqual([]);
	});

	it("keeps recurring: true apart from an installment", async () => {
		expect(
			await failingFields({
				recurring: true,
				installment: { number: 1, total: 12 }
			})
		).toEqual(["recurring"]);
	});

	it.each([
		"sectionId",
		"description",
		"amount",
		"paid",
		"sortOrder",
		"recurring",
		"installment"
	])("rejects null in %s", async field => {
		expect(await failingFields({ [field]: null })).toEqual([field]);
	});

	it.each(["shareType", "shareValue", "notes"])(
		"accepts null in %s",
		async field => {
			expect(await failingFields({ [field]: null })).toEqual([]);
		}
	);

	it.each([
		["amount", Number.MAX_SAFE_INTEGER + 1],
		["shareValue", 1e20],
		["sortOrder", 2_147_483_648],
		["description", "   "],
		["sectionId", "no-es-uuid"]
	])("keeps the rules of creation for %s with %p", async (field, value) => {
		expect(await failingFields({ [field]: value })).toEqual([field]);
	});

	it("rejects paidAt through the whitelist", async () => {
		const errors = await validate(
			plainToInstance(UpdateTransactionDto, {
				paidAt: "2026-09-05T22:10:00.000Z"
			}),
			{ whitelist: true, forbidNonWhitelisted: true }
		);

		expect(errors.map(error => error.property)).toEqual(["paidAt"]);
	});
});
