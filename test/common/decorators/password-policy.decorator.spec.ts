import { randomBytes } from "node:crypto";

import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { PasswordPolicy } from "../../../src/common/decorators/password-policy.decorator";

class PasswordHolder {
	@PasswordPolicy() readonly password: unknown;
}

async function isAccepted(password: unknown): Promise<boolean> {
	const errors = await validate(
		plainToInstance(PasswordHolder, { password })
	);

	return errors.length === 0;
}

describe("PasswordPolicy", () => {
	it.each([
		"9f3a0c7e",
		"abcdefgh",
		"12345678",
		"Arriendo475000",
		"A1b2C3d4E5",
		"abcdefgh1234567"
	])("accepts the alphanumeric password %p", async password => {
		expect(await isAccepted(password)).toBe(true);
	});

	it.each([
		["shorter than 8 characters", "9f3a0c7"],
		["longer than 15 characters", "abcdefgh12345678"],
		["empty", ""],
		["with spaces", "abcd efgh"],
		["with a hyphen", "arriendo-marzo"],
		["with symbols", "abcdefg!"],
		["with an accent", "contraseña1"],
		["with an emoji", "password🚀"],
		["in another alphabet", "Приветмир"]
	])("rejects a password %s", async (_case, password) => {
		expect(await isAccepted(password)).toBe(false);
	});

	it.each([null, undefined, 12345678, ["abcdefgh"], {}])(
		"rejects the non string value %p",
		async value => {
			expect(await isAccepted(value)).toBe(false);
		}
	);

	it("accepts every password generated with randomBytes(4)", async () => {
		const passwords = Array.from({ length: 200 }, () =>
			randomBytes(4).toString("hex")
		);

		for (const password of passwords)
			expect(await isAccepted(password)).toBe(true);
	});
});
