import { validate } from "class-validator";

import {
	IsInstallment,
	isInstallment
} from "../../../src/transactions/decorators/is-installment.decorator";

const MAX_INT = 2_147_483_647;

class InstallmentInput {
	@IsInstallment() readonly installment: unknown;

	constructor(installment: unknown) {
		this.installment = installment;
	}
}

describe("IsInstallment", () => {
	it.each([
		{ number: 1, total: 1 },
		{ number: 1, total: 12 },
		{ number: 7, total: 8 },
		{ number: 8, total: 8 },
		{ number: MAX_INT, total: MAX_INT },
		{ total: 3, number: 2 }
	])("accepts %p", value => {
		expect(isInstallment(value)).toBe(true);
	});

	it.each([
		[{ number: 0, total: 8 }],
		[{ number: -1, total: 8 }],
		[{ number: 9, total: 8 }],
		[{ number: 1, total: 0 }],
		[{ number: 1.5, total: 8 }],
		[{ number: 1, total: 8.5 }],
		[{ number: "1", total: 8 }],
		[{ number: 1, total: "8" }],
		[{ number: 1, total: MAX_INT + 1 }],
		[{ number: null, total: 8 }],
		[{ number: 1 }],
		[{ total: 8 }],
		[{ number: 1, total: 8, extra: true }],
		[
			{
				number: 1,
				total: 8,
				seriesId: "9e8d7c6b-5a49-4382-a716-05f4e3d2c1b0"
			}
		],
		[{}],
		[[1, 8]],
		[[]],
		["1/8"],
		[8],
		[true],
		[null],
		[undefined]
	])("rejects %p", value => {
		expect(isInstallment(value)).toBe(false);
	});

	it("reports the property with the isInstallment constraint", async () => {
		const [error] = await validate(
			new InstallmentInput({ number: 9, total: 8 })
		);

		expect(error.property).toBe("installment");
		expect(Object.keys(error.constraints ?? {})).toEqual(["isInstallment"]);
	});
});
