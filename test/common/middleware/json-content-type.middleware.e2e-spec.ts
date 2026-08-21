import { api, useTestApp } from "../../helpers/app.helper";
import { createUserWithSession } from "../../helpers/auth.helper";
import { createUser, periodsOf } from "../../helpers/factories.helper";
import { expectError } from "../../helpers/http.helper";

const PERIODS_PATH = "/v1/periods";
const ADMIN_USERS_PATH = "/v1/admin/users";

useTestApp();

describe("Content-Type of requests with a body", () => {
	it.each([
		["text/plain", "year=2026&month=9"],
		["application/x-www-form-urlencoded", "year=2026&month=9"],
		["application/xml", "<period><year>2026</year></period>"],
		["text/json", '{"year":2026,"month":9}']
	])("answers 415 for %s and creates nothing", async (type, body) => {
		const { user, authorization } = await createUserWithSession();

		const response = await api()
			.post(PERIODS_PATH)
			.set("Authorization", authorization)
			.set("Content-Type", type)
			.send(body);

		expect(response.status).toBe(415);
		expect(response.body).toEqual({
			statusCode: 415,
			code: "UNSUPPORTED_MEDIA_TYPE",
			message: "La información debe enviarse en formato JSON"
		});
		expect(await periodsOf(user.id)).toEqual([]);
	});

	it("answers 415 for a multipart body", async () => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.post(PERIODS_PATH)
			.set("Authorization", authorization)
			.field("year", "2026")
			.field("month", "9");

		expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
	});

	it.each([
		"application/json",
		"application/json; charset=utf-8",
		"application/json; charset=UTF-8",
		"Application/JSON"
	])("accepts %s", async type => {
		const { user, authorization } = await createUserWithSession();

		const response = await api()
			.post(PERIODS_PATH)
			.set("Authorization", authorization)
			.set("Content-Type", type)
			.send(JSON.stringify({ year: 2026, month: 9 }));

		expect(response.status).toBe(201);
		expect(await periodsOf(user.id)).toHaveLength(1);
	});
});

describe("Content-Type of requests without a body", () => {
	it("does not touch a PATCH without body even with another Content-Type", async () => {
		const { authorization } = await createUserWithSession({
			isAdmin: true
		});
		const target = await createUser();

		const response = await api()
			.patch(`${ADMIN_USERS_PATH}/${target.id}/deactivate`)
			.set("Authorization", authorization)
			.set("Content-Type", "text/plain");

		expect(response.status).toBe(204);
	});

	it("does not touch a GET without Content-Type", async () => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
	});
});
