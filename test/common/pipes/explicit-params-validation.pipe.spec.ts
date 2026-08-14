import { ArgumentMetadata } from "@nestjs/common";

import { ExplicitParamsValidationPipe } from "../../../src/common/pipes/explicit-params-validation.pipe";

const pipe = new ExplicitParamsValidationPipe({ transform: true });

function numberArgument(type: ArgumentMetadata["type"]): ArgumentMetadata {
	return { type, metatype: Number, data: "month" };
}

describe("ExplicitParamsValidationPipe", () => {
	it.each(["9", "0x9", "9e0", "1e1", "2.026e3"])(
		"leaves the route param %s as written for the explicit pipe to parse",
		async value => {
			await expect(
				pipe.transform(value, numberArgument("param"))
			).resolves.toBe(value);
		}
	);

	it("still converts a numeric query value", async () => {
		await expect(
			pipe.transform("9", numberArgument("query"))
		).resolves.toBe(9);
	});
});
