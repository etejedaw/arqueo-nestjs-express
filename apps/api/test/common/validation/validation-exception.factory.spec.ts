import { ValidationError } from "class-validator";

import { validationExceptionFactory } from "../../../src/common/validation/validation-exception.factory";

function errorOf(
	property: string,
	constraints: Record<string, string>
): ValidationError {
	return { property, constraints, children: [] };
}

describe("validationExceptionFactory", () => {
	it("answers 422 VALIDATION_FAILED with the message to show", () => {
		const exception = validationExceptionFactory([]);

		expect(exception.getStatus()).toBe(422);
		expect(exception.getResponse()).toEqual({
			code: "VALIDATION_FAILED",
			message: "Check the data you entered",
			details: []
		});
	});

	it("translates each constraint to its Spanish message", () => {
		const exception = validationExceptionFactory([
			errorOf("name", { isNotEmpty: "name should not be empty" }),
			errorOf("email", { isEmail: "email must be an email" }),
			errorOf("isAdmin", {
				whitelistValidation: "property isAdmin should not exist"
			})
		]);

		expect(exception.getResponse()).toMatchObject({
			details: [
				{ field: "name", messages: ["Is required"] },
				{ field: "email", messages: ["Must be a valid email"] },
				{
					field: "isAdmin",
					messages: ["This field is not allowed"]
				}
			]
		});
	});

	it("falls back to a generic message for an unknown constraint", () => {
		const exception = validationExceptionFactory([
			errorOf("code", { isSomethingNew: "code is not valid" })
		]);

		expect(exception.getResponse()).toMatchObject({
			details: [{ field: "code", messages: ["Is not a valid value"] }]
		});
	});
});
