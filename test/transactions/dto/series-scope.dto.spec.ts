import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { SeriesScopeDto } from "../../../src/transactions/dto/series-scope.dto";

async function failingFields(query: Record<string, unknown>) {
	const errors = await validate(plainToInstance(SeriesScopeDto, query));

	return errors.map(error => error.property);
}

describe("SeriesScopeDto", () => {
	it.each([{}, { scope: "this" }, { scope: "following" }])(
		"accepts %p",
		async query => {
			expect(await failingFields(query)).toEqual([]);
		}
	);

	it.each([
		"",
		"This",
		"FOLLOWING",
		"all",
		"next",
		["this"],
		["this", "following"]
	])("rejects the scope %p", async scope => {
		expect(await failingFields({ scope })).toEqual(["scope"]);
	});
});
