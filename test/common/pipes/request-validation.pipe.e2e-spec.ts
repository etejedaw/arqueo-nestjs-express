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
			message: "Revisa los datos ingresados",
			details: [{ field: "name", messages: ["Es obligatorio"] }]
		});
	});

	it.each([
		["missing", undefined, "Es obligatorio"],
		["empty", "", "Es obligatorio"],
		["only spaces", "   ", "Es obligatorio"],
		["null", null, "Es obligatorio"],
		["a number", 123, "Debe ser texto"],
		["an array", ["Ana"], "Debe ser texto"],
		["too long", "a".repeat(81), "Es demasiado largo"]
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
			{ field: "name", messages: ["Es obligatorio"] },
			{ field: "email", messages: ["Debe ser un email válido"] },
			{ field: "isAdmin", messages: ["Debe ser verdadero o falso"] }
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
			{ field: "year", messages: ["Debe ser un número entero"] },
			{ field: "month", messages: ["Es mayor que el máximo permitido"] }
		]);
	});
});
