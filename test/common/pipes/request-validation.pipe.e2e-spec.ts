import { api, useTestApp } from "../../helpers/app.helper";
import { createUserWithSession } from "../../helpers/auth.helper";
import { usersRepository } from "../../helpers/factories.helper";
import {
	detailsOf,
	expectUnknownFields,
	expectValidationError
} from "../../helpers/http.helper";

const ADMIN_USERS_PATH = "/v1/admin/users";
const PERIODS_PATH = "/v1/periods";

useTestApp();

async function postUser(body: Record<string, unknown>) {
	const { authorization } = await createUserWithSession({ isAdmin: true });

	return await api()
		.post(ADMIN_USERS_PATH)
		.set("Authorization", authorization)
		.send(body);
}

function validUser(overrides: Record<string, unknown> = {}) {
	return {
		name: "Ana Pérez",
		email: "ana@arqueo.test",
		isAdmin: false,
		...overrides
	};
}

describe("validation errors of the request body", () => {
	it("answers 422 VALIDATION_FAILED with the message to show and details", async () => {
		const response = await postUser(validUser({ name: undefined }));

		expect(response.status).toBe(422);
		expect(response.body).toEqual({
			statusCode: 422,
			code: "VALIDATION_FAILED",
			message: "Check the data you entered",
			details: [{ field: "name", messages: ["Is required"] }]
		});
	});

	it.each([
		["missing", undefined, "Is required"],
		["empty", "", "Is required"],
		["only spaces", "   ", "Is required"],
		["null", null, "Is required"],
		["a number", 123, "Must be text"],
		["an array", ["Ana"], "Must be text"],
		["too long", "a".repeat(81), "Is too long"]
	])("answers a name %s with a single message", async (_, name, message) => {
		const response = await postUser(validUser({ name }));

		expect(detailsOf(response)).toEqual([
			{ field: "name", messages: [message] }
		]);
	});

	it("answers each invalid field with its own single message", async () => {
		const response = await postUser({
			email: "no-es-email",
			isAdmin: "si"
		});

		expectValidationError(response, ["name", "email", "isAdmin"]);
		expect(detailsOf(response)).toEqual([
			{ field: "name", messages: ["Is required"] },
			{ field: "email", messages: ["Must be a valid email"] },
			{ field: "isAdmin", messages: ["Must be true or false"] }
		]);
		expect(await usersRepository().count()).toBe(1);
	});

	it("answers 422 for a field the DTO does not declare and creates nothing", async () => {
		const response = await postUser(validUser({ password: "elegida1" }));

		expectUnknownFields(response, ["password"]);
		expect(await usersRepository().count()).toBe(1);
	});

	it("answers 422 for an empty body with every required field", async () => {
		const response = await postUser({});

		expectValidationError(response, ["name", "email", "isAdmin"]);
	});

	it("answers numbers out of range with a single message", async () => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.post(PERIODS_PATH)
			.set("Authorization", authorization)
			.send({ year: "2026", month: 13 });

		expect(detailsOf(response)).toEqual([
			{ field: "year", messages: ["Must be an integer"] },
			{
				field: "month",
				messages: ["Is greater than the maximum allowed"]
			}
		]);
	});
});
