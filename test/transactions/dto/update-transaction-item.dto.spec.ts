import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { UpdateTransactionItemDto } from "../../../src/transactions/dto/update-transaction-item.dto";

async function failingFields(body: Record<string, unknown>) {
	const errors = await validate(
		plainToInstance(UpdateTransactionItemDto, body)
	);

	return errors.map(error => error.property);
}

describe("UpdateTransactionItemDto", () => {
	it("accepts an empty body", async () => {
		expect(await failingFields({})).toEqual([]);
	});

	it("accepts a full valid body", async () => {
		expect(
			await failingFields({
				description: "Feria",
				amount: -1000,
				date: "2026-10-01",
				shareType: "percent",
				shareValue: 50
			})
		).toEqual([]);
	});

	it.each(["description", "amount", "date"])(
		"rejects null in %s",
		async field => {
			expect(await failingFields({ [field]: null })).toEqual([field]);
		}
	);

	it.each(["shareType", "shareValue"])("accepts null in %s", async field => {
		expect(await failingFields({ [field]: null })).toEqual([]);
	});

	it.each([
		["date", "2026-13-01"],
		["amount", 1e20],
		["shareValue", 1.5]
	])("keeps the rules of creation for %s with %p", async (field, value) => {
		expect(await failingFields({ [field]: value })).toEqual([field]);
	});
});
