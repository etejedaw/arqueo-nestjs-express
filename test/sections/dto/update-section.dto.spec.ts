import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { UpdateSectionDto } from "../../../src/sections/dto/update-section.dto";

const nonNullableFields = [
	"sortOrder",
	"countsInTotal",
	"recurringByDefault",
	"shareType",
	"shareValue",
	"name"
];

const failingFields = async (body: Record<string, unknown>) =>
	(await validate(plainToInstance(UpdateSectionDto, body))).map(
		error => error.property
	);

describe("UpdateSectionDto", () => {
	it.each([
		["sortOrder", 2_147_483_647, []],
		["sortOrder", 2_147_483_648, ["sortOrder"]],
		["shareValue", Number.MAX_SAFE_INTEGER, []],
		["shareValue", 1e20, ["shareValue"]]
	])(
		"checks the upper bound of %s with %p",
		async (field, value, expected) => {
			expect(await failingFields({ [field]: value })).toEqual(expected);
		}
	);

	it("accepts an empty body", async () => {
		expect(await failingFields({})).toEqual([]);
	});

	it("accepts a full valid body", async () => {
		expect(
			await failingFields({
				name: "Egresos Hogar",
				description: "Cuentas del hogar",
				sortOrder: 2,
				countsInTotal: false,
				recurringByDefault: true,
				shareType: "fixed",
				shareValue: 5000
			})
		).toEqual([]);
	});

	it.each(nonNullableFields)("rejects null in %s", async field => {
		expect(await failingFields({ [field]: null })).toEqual([field]);
	});

	it("accepts null in description", async () => {
		expect(await failingFields({ description: null })).toEqual([]);
	});

	it.each(["code", "connect", "type"])(
		"rejects %s through the whitelist",
		async field => {
			const dto = plainToInstance(UpdateSectionDto, { [field]: "x" });

			expect(Object.keys(dto)).toContain(field);
			const keys = Reflect.getMetadataKeys(UpdateSectionDto.prototype);
			expect(keys).toBeDefined();
			const errors = await validate(dto, {
				whitelist: true,
				forbidNonWhitelisted: true
			});

			expect(errors.map(error => error.property)).toEqual([field]);
		}
	);
});
