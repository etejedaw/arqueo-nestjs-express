import { validate } from "class-validator";

import { ExcludesInstallment } from "../../../src/transactions/decorators/excludes-installment.decorator";

class SeriesInput {
	@ExcludesInstallment() readonly recurring: unknown;
	readonly installment?: unknown;

	constructor(recurring: unknown, installment?: unknown) {
		this.recurring = recurring;
		this.installment = installment;
	}
}

async function constraintsOf(input: SeriesInput): Promise<string[]> {
	const errors = await validate(input);

	return errors.flatMap(error => Object.keys(error.constraints ?? {}));
}

describe("ExcludesInstallment", () => {
	it("rejects recurring: true together with an installment", async () => {
		expect(
			await constraintsOf(new SeriesInput(true, { number: 1, total: 8 }))
		).toEqual(["excludesInstallment"]);
	});

	it("rejects recurring: true even with an invalid installment", async () => {
		expect(await constraintsOf(new SeriesInput(true, null))).toEqual([
			"excludesInstallment"
		]);
	});

	it.each([
		[true, undefined],
		[false, { number: 1, total: 8 }],
		[false, undefined],
		[undefined, { number: 1, total: 8 }]
	])(
		"accepts recurring %p with installment %p",
		async (recurring, installment) => {
			expect(
				await constraintsOf(new SeriesInput(recurring, installment))
			).toEqual([]);
		}
	);
});
