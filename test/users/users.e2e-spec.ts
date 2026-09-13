import { compareSync } from "bcrypt";
import type { Response, Test } from "supertest";
import { DataSource, QueryRunner } from "typeorm";

import { User } from "../../src/users/entities/user.entity";
import { api, testApp, useTestApp } from "../helpers/app.helper";
import {
	bearer,
	createUserWithSession,
	signAccessToken
} from "../helpers/auth.helper";
import {
	createUser,
	createUserWithPassword,
	DEFAULT_PASSWORD,
	usersRepository
} from "../helpers/factories.helper";
import {
	detailsOf,
	expectError,
	expectUnknownFields,
	expectValidationError,
	keysOf
} from "../helpers/http.helper";

const ME_PATH = "/v1/users/me";
const PASSWORD_PATH = "/v1/users/me/password";
const LOGIN_PATH = "/v1/auth/login";
const USER_RESPONSE_KEYS = ["email", "id", "name", "role"];
const MAX_NAME_LENGTH = 80;
const NEW_PASSWORD = "Arriendo475000";
const WRONG_SECRET = "another-secret-that-is-not-the-app-one";
const OVERSIZED_PASSWORD_LENGTH = 200_000;
const ADMIN_USERS_PATH = "/v1/admin/users";
const LOCK_WAIT_ATTEMPTS = 500;
const LOCK_POLL_INTERVAL_MS = 10;
const MS_PER_SECOND = 1_000;
const ISSUED_BEFORE_THE_CHANGE_MS = 60_000;

const PROTOTYPE_POLLUTION_BODIES: [string, string][] = [
	["a __proto__ key", '{"__proto__": {"isAdmin": true}}'],
	["a constructor key", '{"constructor": {"prototype": {"isAdmin": true}}}']
];

const FORBIDDEN_PROFILE_FIELDS: [string, unknown][] = [
	["email", "hacker@arqueo.test"],
	["isAdmin", true],
	["password", "hacked-password"],
	["id", "00000000-0000-4000-8000-000000000000"],
	["deletedAt", "2020-01-01T00:00:00.000Z"],
	["createdAt", "2020-01-01T00:00:00.000Z"]
];

const NON_STRING_VALUES: [string, unknown][] = [
	["a number", 9],
	["a decimal", 9.5],
	["a huge number", 1e20],
	["true", true],
	["false", false],
	["an array", ["Ada"]],
	["an object", { first: "Ada" }]
];

const ODD_NAMES: [string, string][] = [
	["emojis", "Ada 🚀 Lovelace 💸"],
	["cyrillic", "Привет"],
	["japanese", "日本語"],
	["only symbols", "!!!"],
	["a number as text", "9"],
	["SQL injection", "Robert'); DROP TABLE users;--"],
	["HTML", "<script>alert('x')</script>"]
];

async function login(email: string, password: string) {
	return await api().post(LOGIN_PATH).send({ email, password });
}

async function sessionOfDeactivatedUser(): Promise<string> {
	const { user, authorization } = await createUserWithSession();
	await usersRepository().softDelete(user.id);

	return authorization;
}

async function sessionOfDeletedUser(): Promise<string> {
	const { user, authorization } = await createUserWithSession();
	await usersRepository().delete(user.id);

	return authorization;
}

async function storedUser(id: string) {
	return await usersRepository().findOneOrFail({
		where: { id },
		withDeleted: true
	});
}

useTestApp();

describe("GET /v1/users/me", () => {
	it("returns the profile with exactly the exposed fields", async () => {
		const { user, authorization } = await createUserWithSession({
			name: "Ada Lovelace",
			email: "ada@arqueo.test"
		});

		const response = await api()
			.get(ME_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({
			id: user.id,
			name: "Ada Lovelace",
			email: "ada@arqueo.test",
			role: "user"
		});
		expect(keysOf(response.body)).toEqual(USER_RESPONSE_KEYS);
	});

	it("returns the admin role of an admin without the password or any other column", async () => {
		const { authorization } = await createUserWithSession({
			isAdmin: true
		});

		const response = await api()
			.get(ME_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({ role: "admin" });
		expect(keysOf(response.body)).toEqual(USER_RESPONSE_KEYS);
		expect(JSON.stringify(response.body)).not.toContain("$2");
	});

	it("returns the current data after the user was edited in the database", async () => {
		const { user, authorization } = await createUserWithSession();
		await usersRepository().update(user.id, { name: "Renamed Elsewhere" });

		const response = await api()
			.get(ME_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({ name: "Renamed Elsewhere" });
	});

	it("returns each user their own profile", async () => {
		const first = await createUserWithSession({ name: "First" });
		const second = await createUserWithSession({ name: "Second" });

		const firstResponse = await api()
			.get(ME_PATH)
			.set("Authorization", first.authorization);
		const secondResponse = await api()
			.get(ME_PATH)
			.set("Authorization", second.authorization);

		expect(firstResponse.body).toMatchObject({
			id: first.user.id,
			name: "First"
		});
		expect(secondResponse.body).toMatchObject({
			id: second.user.id,
			name: "Second"
		});
	});

	it("rejects a request without a session", async () => {
		const response = await api().get(ME_PATH);

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("rejects a garbage token", async () => {
		const response = await api()
			.get(ME_PATH)
			.set("Authorization", "Bearer not-a-token");

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("rejects an authorization header that is not a bearer token", async () => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.get(ME_PATH)
			.set("Authorization", authorization.replace("Bearer ", "Basic "));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("rejects an expired token", async () => {
		const { user } = await createUserWithSession();
		const token = await signAccessToken(user.id, { expiresIn: -10 });

		const response = await api()
			.get(ME_PATH)
			.set("Authorization", bearer(token));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("rejects a token signed with another secret", async () => {
		const { user } = await createUserWithSession();
		const token = await signAccessToken(user.id, { secret: WRONG_SECRET });

		const response = await api()
			.get(ME_PATH)
			.set("Authorization", bearer(token));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("rejects a token of a user that does not exist", async () => {
		const token = await signAccessToken(
			"00000000-0000-4000-8000-000000000000"
		);

		const response = await api()
			.get(ME_PATH)
			.set("Authorization", bearer(token));

		expectError(response, 401, "UNAUTHORIZED");
	});
});

describe("GET /v1/users/me with unexpected input", () => {
	it("rejects the token of a deactivated user", async () => {
		const authorization = await sessionOfDeactivatedUser();

		const response = await api()
			.get(ME_PATH)
			.set("Authorization", authorization);

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("rejects the token of a deleted user", async () => {
		const authorization = await sessionOfDeletedUser();

		const response = await api()
			.get(ME_PATH)
			.set("Authorization", authorization);

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("returns the own profile and nothing else when the query string names another user", async () => {
		const { user, authorization } = await createUserWithSession();
		const other = await createUser({ isAdmin: true });

		const response = await api()
			.get(ME_PATH)
			.query({ id: other.id, email: other.email, isAdmin: "true" })
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({
			id: user.id,
			name: user.name,
			email: user.email,
			role: "user"
		});
	});

	it("returns the own profile when a JSON body names another user", async () => {
		const { user, authorization } = await createUserWithSession();
		const other = await createUser();

		const response = await api()
			.get(ME_PATH)
			.set("Authorization", authorization)
			.send({ id: other.id });

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({ id: user.id });
	});

	it("returns the own profile through the path with a trailing slash", async () => {
		const { user, authorization } = await createUserWithSession();

		const response = await api()
			.get(`${ME_PATH}/`)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({ id: user.id });
	});

	it.each([
		["another user's id", (other: User) => other.id],
		[
			"another user's id in upper case",
			(other: User) => other.id.toUpperCase()
		],
		["another user's email", (other: User) => other.email],
		["a double slash before me", () => "/me"],
		["an encoded slash", () => "me%2Fpassword"]
	])(
		"answers 404 without data for the path with %s",
		async (_name, segment) => {
			const { authorization } = await createUserWithSession();
			const other = await createUser();

			const response = await api()
				.get(`/v1/users/${segment(other)}`)
				.set("Authorization", authorization);

			expectError(response, 404, "NOT_FOUND");
			expect(JSON.stringify(response.body)).not.toContain(other.email);
		}
	);

	it("shows the name and email right after the admin changes them", async () => {
		const { user, authorization } = await createUserWithSession();
		await api()
			.patch(`${ADMIN_USERS_PATH}/${user.id}`)
			.set("Authorization", await adminAuthorization())
			.send({ name: "Renamed By Admin", email: "renamed@arqueo.test" })
			.expect(200);

		const response = await api()
			.get(ME_PATH)
			.set("Authorization", authorization);

		expect(response.body).toEqual({
			id: user.id,
			name: "Renamed By Admin",
			email: "renamed@arqueo.test",
			role: "user"
		});
	});

	it("answers 401 right after the admin deactivates the account and 200 once reactivated", async () => {
		const { user, authorization } = await createUserWithSession();
		const admin = await adminAuthorization();
		await api()
			.patch(`${ADMIN_USERS_PATH}/${user.id}/deactivate`)
			.set("Authorization", admin)
			.expect(204);
		const blocked = await api()
			.get(ME_PATH)
			.set("Authorization", authorization);

		await api()
			.patch(`${ADMIN_USERS_PATH}/${user.id}/reactivate`)
			.set("Authorization", admin)
			.expect(204);
		const allowed = await api()
			.get(ME_PATH)
			.set("Authorization", authorization);

		expectError(blocked, 401, "UNAUTHORIZED");
		expect(allowed.status).toBe(200);
	});

	it("shows the admin role right after the admin grants it", async () => {
		const { user, authorization } = await createUserWithSession();
		await api()
			.patch(`${ADMIN_USERS_PATH}/${user.id}`)
			.set("Authorization", await adminAuthorization())
			.send({ isAdmin: true })
			.expect(200);

		const response = await api()
			.get(ME_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({ role: "admin" });
	});

	it("shows the user role right after the admin removes the admin role", async () => {
		const { user, authorization } = await createUserWithSession({
			isAdmin: true
		});
		await api()
			.patch(`${ADMIN_USERS_PATH}/${user.id}`)
			.set("Authorization", await adminAuthorization())
			.send({ isAdmin: false })
			.expect(200);

		const response = await api()
			.get(ME_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({ role: "user" });
		expect(keysOf(response.body)).toEqual(USER_RESPONSE_KEYS);
	});
});

describe("PATCH /v1/users/me", () => {
	it("changes the name and saves it", async () => {
		const { user, authorization } = await createUserWithSession({
			name: "Ada Lovelace",
			email: "ada@arqueo.test"
		});

		const response = await api()
			.patch(ME_PATH)
			.set("Authorization", authorization)
			.send({ name: "Ada King" });

		expect(response.status).toBe(200);
		expect(response.body).toEqual({
			id: user.id,
			name: "Ada King",
			email: "ada@arqueo.test",
			role: "user"
		});
		expect(keysOf(response.body)).toEqual(USER_RESPONSE_KEYS);
		expect((await storedUser(user.id)).name).toBe("Ada King");
	});

	it("returns the admin role of an admin who changes the name", async () => {
		const { authorization } = await createUserWithSession({
			isAdmin: true
		});

		const response = await api()
			.patch(ME_PATH)
			.set("Authorization", authorization)
			.send({ name: "Ada King" });

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({
			name: "Ada King",
			role: "admin"
		});
		expect(keysOf(response.body)).toEqual(USER_RESPONSE_KEYS);
	});

	it("trims the spaces around the name before saving it", async () => {
		const { user, authorization } = await createUserWithSession();

		const response = await api()
			.patch(ME_PATH)
			.set("Authorization", authorization)
			.send({ name: "   Ada King \t " });

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({ name: "Ada King" });
		expect((await storedUser(user.id)).name).toBe("Ada King");
	});

	it("keeps the rest of the account untouched", async () => {
		const { user, authorization } = await createUserWithSession({
			isAdmin: true
		});
		const before = await storedUser(user.id);

		await api()
			.patch(ME_PATH)
			.set("Authorization", authorization)
			.send({ name: "Ada King" });

		const after = await storedUser(user.id);
		expect(after).toMatchObject({
			id: before.id,
			email: before.email,
			password: before.password,
			isAdmin: true,
			deletedAt: null
		});
	});

	it("does not affect other users", async () => {
		const { authorization } = await createUserWithSession();
		const other = await createUser({ name: "Other User" });

		await api()
			.patch(ME_PATH)
			.set("Authorization", authorization)
			.send({ name: "Ada King" });

		expect(await storedUser(other.id)).toMatchObject({
			name: "Other User",
			email: other.email,
			password: other.password
		});
	});

	it.each(FORBIDDEN_PROFILE_FIELDS)(
		"rejects the %s field and changes nothing",
		async (field, value) => {
			const { user, authorization } = await createUserWithSession();
			const before = await storedUser(user.id);

			const response = await api()
				.patch(ME_PATH)
				.set("Authorization", authorization)
				.send({ [field]: value });

			expectUnknownFields(response, [field]);
			expect(await storedUser(user.id)).toEqual(before);
		}
	);

	it("does not let a user make themselves admin", async () => {
		const { user, authorization } = await createUserWithSession();

		const response = await api()
			.patch(ME_PATH)
			.set("Authorization", authorization)
			.send({ isAdmin: true });

		expectUnknownFields(response, ["isAdmin"]);
		expect((await storedUser(user.id)).isAdmin).toBe(false);
	});

	it("does not let a user make themselves admin together with a valid name", async () => {
		const { user, authorization } = await createUserWithSession({
			name: "Original"
		});

		const response = await api()
			.patch(ME_PATH)
			.set("Authorization", authorization)
			.send({ name: "Sneaky", isAdmin: true });

		expectUnknownFields(response, ["isAdmin"]);
		expect(await storedUser(user.id)).toMatchObject({
			name: "Original",
			isAdmin: false
		});
	});

	it("does not let a user reactivate or delete themselves through deletedAt", async () => {
		const { user, authorization } = await createUserWithSession();

		const response = await api()
			.patch(ME_PATH)
			.set("Authorization", authorization)
			.send({ deletedAt: new Date().toISOString() });

		expectUnknownFields(response, ["deletedAt"]);
		expect((await storedUser(user.id)).deletedAt).toBeNull();
	});

	it("rejects an empty name", async () => {
		const { user, authorization } = await createUserWithSession({
			name: "Original"
		});

		const response = await api()
			.patch(ME_PATH)
			.set("Authorization", authorization)
			.send({ name: "" });

		expectValidationError(response, ["name"]);
		expect((await storedUser(user.id)).name).toBe("Original");
	});

	it("rejects a name made only of spaces", async () => {
		const { user, authorization } = await createUserWithSession({
			name: "Original"
		});

		const response = await api()
			.patch(ME_PATH)
			.set("Authorization", authorization)
			.send({ name: "     " });

		expectValidationError(response, ["name"]);
		expect((await storedUser(user.id)).name).toBe("Original");
	});

	it("accepts a name of the maximum length", async () => {
		const { user, authorization } = await createUserWithSession();
		const name = "a".repeat(MAX_NAME_LENGTH);

		const response = await api()
			.patch(ME_PATH)
			.set("Authorization", authorization)
			.send({ name });

		expect(response.status).toBe(200);
		expect((await storedUser(user.id)).name).toBe(name);
	});

	it("rejects a name one character over the maximum length", async () => {
		const { user, authorization } = await createUserWithSession({
			name: "Original"
		});

		const response = await api()
			.patch(ME_PATH)
			.set("Authorization", authorization)
			.send({ name: "a".repeat(MAX_NAME_LENGTH + 1) });

		expectValidationError(response, ["name"]);
		expect((await storedUser(user.id)).name).toBe("Original");
	});

	it("counts the maximum length after trimming the name", async () => {
		const { user, authorization } = await createUserWithSession();
		const name = "a".repeat(MAX_NAME_LENGTH);

		const response = await api()
			.patch(ME_PATH)
			.set("Authorization", authorization)
			.send({ name: `  ${name}  ` });

		expect(response.status).toBe(200);
		expect((await storedUser(user.id)).name).toBe(name);
	});

	it("returns the profile unchanged for an empty body", async () => {
		const { user, authorization } = await createUserWithSession({
			name: "Original",
			email: "same@arqueo.test"
		});

		const response = await api()
			.patch(ME_PATH)
			.set("Authorization", authorization)
			.send({});

		expect(response.status).toBe(200);
		expect(response.body).toEqual({
			id: user.id,
			name: "Original",
			email: "same@arqueo.test",
			role: "user"
		});
	});

	it("returns the profile unchanged when no body is sent", async () => {
		const { authorization } = await createUserWithSession({
			name: "Original"
		});

		const response = await api()
			.patch(ME_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({ name: "Original" });
	});

	it("rejects a request without a session", async () => {
		const response = await api().patch(ME_PATH).send({ name: "Ada" });

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("rejects a garbage token", async () => {
		const response = await api()
			.patch(ME_PATH)
			.set("Authorization", "Bearer not-a-token")
			.send({ name: "Ada" });

		expectError(response, 401, "UNAUTHORIZED");
	});
});

describe("PATCH /v1/users/me with unexpected input", () => {
	describe("double clicks and repeated edits", () => {
		it("applies two identical requests sent at the same time", async () => {
			const { user, authorization } = await createUserWithSession();

			const responses = await Promise.all(
				[1, 2].map(
					async () =>
						await api()
							.patch(ME_PATH)
							.set("Authorization", authorization)
							.send({ name: "Ada King" })
				)
			);

			expect(responses.map(({ status }) => status)).toEqual([200, 200]);
			expect((await storedUser(user.id)).name).toBe("Ada King");
		});

		it("leaves one of the names when two different requests run at the same time", async () => {
			const { user, authorization } = await createUserWithSession();

			const responses = await Promise.all(
				["First Name", "Second Name"].map(
					async name =>
						await api()
							.patch(ME_PATH)
							.set("Authorization", authorization)
							.send({ name })
				)
			);

			expect(responses.map(({ status }) => status)).toEqual([200, 200]);
			expect(["First Name", "Second Name"]).toContain(
				(await storedUser(user.id)).name
			);
		});

		it("answers 200 and keeps the profile when the name sent is the current one", async () => {
			const { user, authorization } = await createUserWithSession({
				name: "Ada Lovelace"
			});

			const first = await patchMe(authorization, {
				name: "Ada Lovelace"
			});
			const second = await patchMe(authorization, {
				name: "Ada Lovelace"
			});

			expect(first.status).toBe(200);
			expect(second.status).toBe(200);
			expect(second.body).toMatchObject({ name: "Ada Lovelace" });
			expect((await storedUser(user.id)).name).toBe("Ada Lovelace");
		});

		it("keeps the user's name and the admin's email when both edit the account at once", async () => {
			const { user, authorization } = await createUserWithSession({
				name: "Original"
			});

			const [own, admin] = await Promise.all([
				patchMe(authorization, { name: "Chosen By User" }),
				api()
					.patch(`${ADMIN_USERS_PATH}/${user.id}`)
					.set("Authorization", await adminAuthorization())
					.send({ email: "changed-by-admin@arqueo.test" })
			]);

			expect(own.status).toBe(200);
			expect(admin.status).toBe(200);
			expect(await storedUser(user.id)).toMatchObject({
				name: "Chosen By User",
				email: "changed-by-admin@arqueo.test"
			});
		});

		it("leaves one of the names when the user and the admin rename the account at once", async () => {
			const { user, authorization } = await createUserWithSession();

			const responses = await Promise.all([
				patchMe(authorization, { name: "Chosen By User" }),
				api()
					.patch(`${ADMIN_USERS_PATH}/${user.id}`)
					.set("Authorization", await adminAuthorization())
					.send({ name: "Chosen By Admin" })
			]);

			expect(responses.map(({ status }) => status)).toEqual([200, 200]);
			expect(["Chosen By User", "Chosen By Admin"]).toContain(
				(await storedUser(user.id)).name
			);
		});
	});

	describe("wrong types and shapes", () => {
		it("rejects a null name", async () => {
			const { user, authorization } = await createUserWithSession({
				name: "Original"
			});

			const response = await api()
				.patch(ME_PATH)
				.set("Authorization", authorization)
				.send({ name: null });

			expectValidationError(response, ["name"]);
			expect((await storedUser(user.id)).name).toBe("Original");
		});

		it.each(NON_STRING_VALUES)(
			"rejects %s as the name",
			async (_description, value) => {
				const { user, authorization } = await createUserWithSession({
					name: "Original"
				});

				const response = await api()
					.patch(ME_PATH)
					.set("Authorization", authorization)
					.send({ name: value });

				expectValidationError(response, ["name"]);
				expect((await storedUser(user.id)).name).toBe("Original");
			}
		);

		it.each([
			["a negative number", -1],
			["zero", 0],
			["an empty array", []],
			["an empty object", {}]
		])("rejects %s as the name", async (_description, value) => {
			const { user, authorization } = await createUserWithSession({
				name: "Original"
			});

			const response = await patchMe(authorization, { name: value });

			expectValidationError(response, ["name"]);
			expect((await storedUser(user.id)).name).toBe("Original");
		});

		it("rejects a body that is not valid JSON", async () => {
			const { authorization } = await createUserWithSession();

			const response = await api()
				.patch(ME_PATH)
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("{ name: 'Ada'");

			expectError(response, 400, "BAD_REQUEST");
		});

		it("rejects an array as the body", async () => {
			const { user, authorization } = await createUserWithSession({
				name: "Original"
			});

			const response = await api()
				.patch(ME_PATH)
				.set("Authorization", authorization)
				.send([{ name: "Ada" }]);

			expectError(response, 422, "VALIDATION_FAILED");
			expect((await storedUser(user.id)).name).toBe("Original");
		});

		it("rejects an empty array as the body", async () => {
			const { user, authorization } = await createUserWithSession({
				name: "Original"
			});

			const response = await api()
				.patch(ME_PATH)
				.set("Authorization", authorization)
				.send([]);

			expectError(response, 422, "VALIDATION_FAILED");
			expect((await storedUser(user.id)).name).toBe("Original");
		});

		it.each([
			["JSON null", "null"],
			["a JSON string", '"Ada King"'],
			["a JSON number", "42"]
		])("answers 400 for a body that is %s", async (_name, body) => {
			const { user, authorization } = await createUserWithSession({
				name: "Original"
			});

			const response = await api()
				.patch(ME_PATH)
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send(body);

			expectError(response, 400, "BAD_REQUEST");
			expect((await storedUser(user.id)).name).toBe("Original");
		});

		it.each(PROTOTYPE_POLLUTION_BODIES)(
			"does not grant the admin role through %s",
			async (_name, body) => {
				const { user, authorization } = await createUserWithSession();

				const response = await api()
					.patch(ME_PATH)
					.set("Authorization", authorization)
					.set("Content-Type", "application/json")
					.send(body);

				expect(response.status).toBeLessThan(500);
				expect(response.body).not.toHaveProperty("isAdmin");
				expect((await storedUser(user.id)).isAdmin).toBe(false);
				expect(
					(
						await api()
							.get(ADMIN_USERS_PATH)
							.set("Authorization", authorization)
					).status
				).toBe(403);
			}
		);

		it.each(PROTOTYPE_POLLUTION_BODIES)(
			"rejects %s as a field the profile does not declare",
			async (_name, body) => {
				const { authorization } = await createUserWithSession();

				const response = await api()
					.patch(ME_PATH)
					.set("Authorization", authorization)
					.set("Content-Type", "application/json")
					.send(body);

				expectError(response, 422, "VALIDATION_FAILED");
			}
		);

		it("answers 415 to a form encoded body and keeps the name", async () => {
			const { user, authorization } = await createUserWithSession({
				name: "Original"
			});

			const response = await api()
				.patch(ME_PATH)
				.set("Authorization", authorization)
				.type("form")
				.send({ name: "Ada King" });

			expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
			expect((await storedUser(user.id)).name).toBe("Original");
		});

		it("answers 413 to a name over the body size limit and keeps the name", async () => {
			const { user, authorization } = await createUserWithSession({
				name: "Original"
			});

			const response = await patchMe(authorization, {
				name: "a".repeat(OVERSIZED_PASSWORD_LENGTH)
			});

			expectError(response, 413, "PAYLOAD_TOO_LARGE");
			expect((await storedUser(user.id)).name).toBe("Original");
		});
	});

	describe("names as people type them", () => {
		it.each(ODD_NAMES)(
			"saves a name with %s exactly as written",
			async (_description, name) => {
				const { user, authorization } = await createUserWithSession();

				const response = await api()
					.patch(ME_PATH)
					.set("Authorization", authorization)
					.send({ name });

				expect(response.status).toBe(200);
				expect(response.body).toMatchObject({ name });
				expect((await storedUser(user.id)).name).toBe(name);
				expect(await usersRepository().count()).toBe(1);
			}
		);

		it("rejects a huge name without a server error", async () => {
			const { user, authorization } = await createUserWithSession({
				name: "Original"
			});

			const response = await api()
				.patch(ME_PATH)
				.set("Authorization", authorization)
				.send({ name: "a".repeat(50_000) });

			expectValidationError(response, ["name"]);
			expect((await storedUser(user.id)).name).toBe("Original");
		});

		it.each([
			["accents, ñ and an apostrophe", "José Ñuñoa O'Higgins"],
			["capital letters", "ADA LOVELACE"],
			["two spaces inside", "Ada  King"],
			["a line break inside", "Ada\nKing"],
			["the word null", "null"],
			["the word undefined", "undefined"]
		])("saves a name with %s as typed", async (_description, name) => {
			const { user, authorization } = await createUserWithSession();

			const response = await patchMe(authorization, { name });

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({ name });
			expect((await storedUser(user.id)).name).toBe(name);
		});

		it.each([
			["tabs and line breaks", "\t\n \r\n"],
			["non-breaking spaces", "\u00a0\u00a0"]
		])("rejects a name made only of %s", async (_description, name) => {
			const { user, authorization } = await createUserWithSession({
				name: "Original"
			});

			const response = await patchMe(authorization, { name });

			expectValidationError(response, ["name"]);
			expect((await storedUser(user.id)).name).toBe("Original");
		});

		it.each([
			["emojis", "😀"],
			["ñ", "ñ"]
		])(
			"accepts the maximum length written with %s and rejects one more",
			async (_description, character) => {
				const { user, authorization } = await createUserWithSession();
				const name = character.repeat(MAX_NAME_LENGTH);

				const exact = await patchMe(authorization, { name });
				const tooLong = await patchMe(authorization, {
					name: character.repeat(MAX_NAME_LENGTH + 1)
				});

				expect(exact.status).toBe(200);
				expectValidationError(tooLong, ["name"]);
				expect((await storedUser(user.id)).name).toBe(name);
			}
		);
	});

	describe("manipulated URLs", () => {
		it("edits only the own profile when the query string names another user", async () => {
			const { user, authorization } = await createUserWithSession();
			const other = await createUser({ name: "Other User" });

			const response = await api()
				.patch(ME_PATH)
				.query({ id: other.id, isAdmin: "true" })
				.set("Authorization", authorization)
				.send({ name: "Ada King" });

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				id: user.id,
				name: "Ada King"
			});
			expect(await storedUser(user.id)).toMatchObject({ isAdmin: false });
			expect((await storedUser(other.id)).name).toBe("Other User");
		});

		it.each([
			["another user's id", (other: User) => other.id],
			[
				"another user's id in upper case",
				(other: User) => other.id.toUpperCase()
			]
		])(
			"answers 404 and changes nothing for the path with %s",
			async (_name, segment) => {
				const { user, authorization } = await createUserWithSession({
					name: "Original"
				});
				const other = await createUser({ name: "Other User" });

				const response = await api()
					.patch(`/v1/users/${segment(other)}`)
					.set("Authorization", authorization)
					.send({ name: "Hijacked" });

				expectError(response, 404, "NOT_FOUND");
				expect((await storedUser(other.id)).name).toBe("Other User");
				expect((await storedUser(user.id)).name).toBe("Original");
			}
		);

		it("edits the own profile through the path with a trailing slash", async () => {
			const { user, authorization } = await createUserWithSession();

			const response = await api()
				.patch(`${ME_PATH}/`)
				.set("Authorization", authorization)
				.send({ name: "Ada King" });

			expect(response.status).toBe(200);
			expect((await storedUser(user.id)).name).toBe("Ada King");
		});
	});

	describe("sessions that changed in between", () => {
		it("rejects the token of a deactivated user and changes nothing", async () => {
			const { user, authorization } = await createUserWithSession({
				name: "Original"
			});
			await usersRepository().softDelete(user.id);

			const response = await api()
				.patch(ME_PATH)
				.set("Authorization", authorization)
				.send({ name: "Ada" });

			expectError(response, 401, "UNAUTHORIZED");
			expect((await storedUser(user.id)).name).toBe("Original");
		});

		it("rejects the token of a deleted user", async () => {
			const authorization = await sessionOfDeletedUser();

			const response = await api()
				.patch(ME_PATH)
				.set("Authorization", authorization)
				.send({ name: "Ada" });

			expectError(response, 401, "UNAUTHORIZED");
		});

		it("still edits the profile after the admin removes the role", async () => {
			const { user, authorization } = await createUserWithSession({
				isAdmin: true
			});
			await api()
				.patch(`${ADMIN_USERS_PATH}/${user.id}`)
				.set("Authorization", await adminAuthorization())
				.send({ isAdmin: false })
				.expect(200);

			const response = await patchMe(authorization, { name: "Ada King" });

			expect(response.status).toBe(200);
			expect(await storedUser(user.id)).toMatchObject({
				name: "Ada King",
				isAdmin: false
			});
		});

		it("answers 401 and keeps the profile when the admin reset the password after the token was issued", async () => {
			const user = await createUser({ name: "Ada Lovelace" });
			const authorization = bearer(
				await signAccessToken(user.id, {
					issuedAt: new Date(Date.now() - ISSUED_BEFORE_THE_CHANGE_MS)
				})
			);
			await api()
				.post(`${ADMIN_USERS_PATH}/${user.id}/reset-password`)
				.set("Authorization", await adminAuthorization())
				.expect(200);

			const response = await patchMe(authorization, { name: "Ada King" });

			expectError(response, 401, "UNAUTHORIZED");
			expect((await storedUser(user.id)).name).toBe("Ada Lovelace");
		});

		it("edits the profile again once the admin reactivates the account", async () => {
			const { user, authorization } = await createUserWithSession();
			const admin = await adminAuthorization();
			await api()
				.patch(`${ADMIN_USERS_PATH}/${user.id}/deactivate`)
				.set("Authorization", admin)
				.expect(204);
			await api()
				.patch(`${ADMIN_USERS_PATH}/${user.id}/reactivate`)
				.set("Authorization", admin)
				.expect(204);

			const response = await patchMe(authorization, { name: "Ada King" });

			expect(response.status).toBe(200);
			expect((await storedUser(user.id)).name).toBe("Ada King");
		});

		it("answers 200 or 401, never 404, when the admin deactivates the account while the edit is in flight", async () => {
			const { user, authorization } = await createUserWithSession({
				name: "Original"
			});

			const response = await whileUserRowIsLocked(
				user.id,
				() => patchMe(authorization, { name: "Late Name" }),
				async runner => {
					await runner.query(
						"UPDATE users SET deleted_at = now() WHERE id = $1",
						[user.id]
					);
				}
			);

			expect([200, 401]).toContain(response.status);
			if (response.status === 401)
				expectError(response, 401, "UNAUTHORIZED");
			expect((await storedUser(user.id)).name).toBe(
				response.status === 200 ? "Late Name" : "Original"
			);
		});
	});
});

describe("PATCH /v1/users/me/password", () => {
	it("changes the password and answers without a body", async () => {
		const user = await createUserWithPassword();
		const authorization = bearer(await signAccessToken(user.id));

		const response = await api()
			.patch(PASSWORD_PATH)
			.set("Authorization", authorization)
			.send({ password: NEW_PASSWORD });

		expect(response.status).toBe(204);
		expect(response.body).toEqual({});
		expect(response.text).toBe("");
	});

	it("lets the user log in with the new password", async () => {
		const user = await createUserWithPassword();
		const authorization = bearer(await signAccessToken(user.id));

		await api()
			.patch(PASSWORD_PATH)
			.set("Authorization", authorization)
			.send({ password: NEW_PASSWORD });

		const response = await login(user.email, NEW_PASSWORD);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({
			accessToken: expect.any(String) as string
		});
	});

	it("rejects the previous password after the change", async () => {
		const user = await createUserWithPassword();
		const authorization = bearer(await signAccessToken(user.id));

		await api()
			.patch(PASSWORD_PATH)
			.set("Authorization", authorization)
			.send({ password: NEW_PASSWORD });

		const response = await login(user.email, DEFAULT_PASSWORD);

		expectError(response, 401, "INVALID_CREDENTIALS");
	});

	it("stores the password hashed and never in plain text", async () => {
		const user = await createUserWithPassword();
		const authorization = bearer(await signAccessToken(user.id));

		await api()
			.patch(PASSWORD_PATH)
			.set("Authorization", authorization)
			.send({ password: NEW_PASSWORD });

		const { password } = await storedUser(user.id);
		expect(password).not.toBe(NEW_PASSWORD);
		expect(password).not.toContain(NEW_PASSWORD);
		expect(password).toMatch(/^\$2[aby]\$\d{2}\$/);
		expect(compareSync(NEW_PASSWORD, password)).toBe(true);
		expect(compareSync(DEFAULT_PASSWORD, password)).toBe(false);
	});

	it("stores a different hash when two users choose the same password", async () => {
		const first = await createUserWithPassword();
		const second = await createUserWithPassword();

		for (const user of [first, second])
			await api()
				.patch(PASSWORD_PATH)
				.set("Authorization", bearer(await signAccessToken(user.id)))
				.send({ password: NEW_PASSWORD });

		expect((await storedUser(first.id)).password).not.toBe(
			(await storedUser(second.id)).password
		);
	});

	it("changes only the password of the account", async () => {
		const user = await createUserWithPassword(DEFAULT_PASSWORD, {
			name: "Ada Lovelace",
			isAdmin: true
		});
		const authorization = bearer(await signAccessToken(user.id));

		await api()
			.patch(PASSWORD_PATH)
			.set("Authorization", authorization)
			.send({ password: NEW_PASSWORD });

		const after = await storedUser(user.id);
		expect(after).toMatchObject({
			id: user.id,
			name: "Ada Lovelace",
			email: user.email,
			isAdmin: true,
			deletedAt: null
		});
		expect(after.password).not.toBe(user.password);
	});

	it("does not affect the password of other users", async () => {
		const user = await createUserWithPassword();
		const other = await createUserWithPassword();
		const authorization = bearer(await signAccessToken(user.id));

		await api()
			.patch(PASSWORD_PATH)
			.set("Authorization", authorization)
			.send({ password: NEW_PASSWORD });

		expect((await storedUser(other.id)).password).toBe(other.password);
		expect((await login(other.email, DEFAULT_PASSWORD)).status).toBe(200);
	});

	it("closes the session used for the change too, so its token answers 401 afterwards", async () => {
		const user = await createUserWithPassword();
		const authorization = bearer(
			await signAccessToken(user.id, {
				issuedAt: new Date(Date.now() - ISSUED_BEFORE_THE_CHANGE_MS)
			})
		);

		await changePassword(authorization, NEW_PASSWORD).expect(204);
		const response = await api()
			.get(ME_PATH)
			.set("Authorization", authorization);

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("records when the password changed without exposing it", async () => {
		const user = await createUserWithPassword();
		const authorization = bearer(await signAccessToken(user.id));

		const before = Date.now();
		await changePassword(authorization, NEW_PASSWORD).expect(204);
		const after = Date.now();
		const { passwordChangedAt } = await storedUser(user.id);
		const relogin = await login(user.email, NEW_PASSWORD);
		const profile = await api()
			.get(ME_PATH)
			.set("Authorization", bearer(accessTokenOf(relogin)));

		expect(passwordChangedAt?.getTime()).toBeGreaterThanOrEqual(
			before - MS_PER_SECOND
		);
		expect(passwordChangedAt?.getTime()).toBeLessThanOrEqual(
			after + MS_PER_SECOND
		);
		expect(keysOf(profile.body)).toEqual(USER_RESPONSE_KEYS);
	});

	it.each([
		["the shape of a generated password", "9f3a0c7e"],
		["exactly 8 characters", "abcd1234"],
		["only digits", "12345678"],
		["upper and lower case letters", "ArriendoMarzo"],
		["exactly 15 characters", "abcdefgh1234567"]
	])(
		"accepts a password with %s and lets the user log in",
		async (_case, password) => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));

			const response = await api()
				.patch(PASSWORD_PATH)
				.set("Authorization", authorization)
				.send({ password });

			expect(response.status).toBe(204);
			expect((await login(user.email, password)).status).toBe(200);
		}
	);

	it.each([
		["a single character", "x"],
		["7 characters", "abc1234"],
		["16 characters", "abcdefgh12345678"],
		["many characters", "a1".repeat(30)],
		["a hyphen", "arriendo-marzo"],
		["only symbols", "!!!!!!!!"]
	])(
		"rejects a password with %s and keeps the current one",
		async (_case, password) => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));

			const response = await api()
				.patch(PASSWORD_PATH)
				.set("Authorization", authorization)
				.send({ password });

			expectValidationError(response, ["password"]);
			expect((await storedUser(user.id)).password).toBe(user.password);
			expect((await login(user.email, DEFAULT_PASSWORD)).status).toBe(
				200
			);
		}
	);

	it("rejects a password of 16 characters with a message in English", async () => {
		const user = await createUserWithPassword();
		const authorization = bearer(await signAccessToken(user.id));

		const response = await api()
			.patch(PASSWORD_PATH)
			.set("Authorization", authorization)
			.send({ password: "abcdefgh12345678" });

		expectValidationError(response, ["password"]);
		expect(detailsOf(response)).toContainEqual({
			field: "password",
			messages: ["Is too long"]
		});
	});

	it("rejects a missing password", async () => {
		const user = await createUserWithPassword();
		const authorization = bearer(await signAccessToken(user.id));

		const response = await api()
			.patch(PASSWORD_PATH)
			.set("Authorization", authorization)
			.send({});

		expectValidationError(response, ["password"]);
		expect((await storedUser(user.id)).password).toBe(user.password);
	});

	it("rejects a request without a body", async () => {
		const user = await createUserWithPassword();
		const authorization = bearer(await signAccessToken(user.id));

		const response = await api()
			.patch(PASSWORD_PATH)
			.set("Authorization", authorization);

		expectValidationError(response, ["password"]);
		expect((await storedUser(user.id)).password).toBe(user.password);
	});

	it("rejects an empty password and keeps the current one", async () => {
		const user = await createUserWithPassword();
		const authorization = bearer(await signAccessToken(user.id));

		const response = await api()
			.patch(PASSWORD_PATH)
			.set("Authorization", authorization)
			.send({ password: "" });

		expectValidationError(response, ["password"]);
		expect((await storedUser(user.id)).password).toBe(user.password);
		expect((await login(user.email, DEFAULT_PASSWORD)).status).toBe(200);
	});

	it.each([
		["currentPassword", DEFAULT_PASSWORD],
		["email", "other@arqueo.test"],
		["isAdmin", true],
		["name", "Other Name"]
	])(
		"rejects the extra %s field and keeps the password",
		async (field, value) => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));

			const response = await api()
				.patch(PASSWORD_PATH)
				.set("Authorization", authorization)
				.send({ password: NEW_PASSWORD, [field]: value });

			expectUnknownFields(response, [field]);
			expect(await storedUser(user.id)).toEqual(user);
		}
	);

	it("rejects a plain text body", async () => {
		const user = await createUserWithPassword();
		const authorization = bearer(await signAccessToken(user.id));

		const response = await api()
			.patch(PASSWORD_PATH)
			.set("Authorization", authorization)
			.set("Content-Type", "text/plain")
			.send(NEW_PASSWORD);

		expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
		expect((await storedUser(user.id)).password).toBe(user.password);
	});

	it("rejects a request without a session", async () => {
		const response = await api()
			.patch(PASSWORD_PATH)
			.send({ password: NEW_PASSWORD });

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("rejects a garbage token and keeps the password", async () => {
		const user = await createUserWithPassword();

		const response = await api()
			.patch(PASSWORD_PATH)
			.set("Authorization", "Bearer not-a-token")
			.send({ password: NEW_PASSWORD });

		expectError(response, 401, "UNAUTHORIZED");
		expect((await storedUser(user.id)).password).toBe(user.password);
	});

	it("rejects an expired token and keeps the password", async () => {
		const user = await createUserWithPassword();
		const token = await signAccessToken(user.id, { expiresIn: -10 });

		const response = await api()
			.patch(PASSWORD_PATH)
			.set("Authorization", bearer(token))
			.send({ password: NEW_PASSWORD });

		expectError(response, 401, "UNAUTHORIZED");
		expect((await storedUser(user.id)).password).toBe(user.password);
	});
});

describe("PATCH /v1/users/me/password with unexpected input", () => {
	describe("double clicks and repeated changes", () => {
		it("never answers a server error when two changes run at the same time", async () => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));
			const passwords = ["FirstPassword1", "SecondPassword2"];

			const responses = await Promise.all(
				passwords.map(
					async password =>
						await api()
							.patch(PASSWORD_PATH)
							.set("Authorization", authorization)
							.send({ password })
				)
			);

			expectEachChangeAppliedOrClosedByTheOther(responses);
			const logins = await Promise.all(
				[...passwords, DEFAULT_PASSWORD].map(
					async password => (await login(user.email, password)).status
				)
			);
			expect(
				logins.slice(0, 2).filter(status => status === 200)
			).toHaveLength(1);
			expect(logins[2]).toBe(401);
		});

		it("keeps the last password after two sequential changes, each from a session opened with the password before it", async () => {
			const user = await createUserWithPassword();
			await changePassword(
				bearer(await signAccessToken(user.id)),
				"FirstNewPassword1"
			).expect(204);
			const relogin = await login(user.email, "FirstNewPassword1");

			await changePassword(
				bearer(accessTokenOf(relogin)),
				NEW_PASSWORD
			).expect(204);

			expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
			expectError(
				await login(user.email, "FirstNewPassword1"),
				401,
				"INVALID_CREDENTIALS"
			);
		});

		it("accepts the current password as the new one and keeps it working", async () => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));

			const response = await changePassword(
				authorization,
				DEFAULT_PASSWORD
			);

			expect(response.status).toBe(204);
			expect((await login(user.email, DEFAULT_PASSWORD)).status).toBe(
				200
			);
		});

		it("applies a double clicked change once or twice, never a server error, and keeps the new password", async () => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));

			const responses = await Promise.all(
				[1, 2].map(() => changePassword(authorization, NEW_PASSWORD))
			);

			expectEachChangeAppliedOrClosedByTheOther(responses);
			expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
			expectError(
				await login(user.email, DEFAULT_PASSWORD),
				401,
				"INVALID_CREDENTIALS"
			);
		});

		it("ends with exactly one valid password when the user and the admin change it at once", async () => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));

			const [own, reset] = await Promise.all([
				changePassword(authorization, NEW_PASSWORD),
				api()
					.post(`${ADMIN_USERS_PATH}/${user.id}/reset-password`)
					.set("Authorization", await adminAuthorization())
			]);

			expect([204, 401]).toContain(own.status);
			if (own.status === 401) expectError(own, 401, "UNAUTHORIZED");
			expect(reset.status).toBe(200);
			const generated = (reset.body as { password: string }).password;
			const logins = await Promise.all(
				[NEW_PASSWORD, generated, DEFAULT_PASSWORD].map(
					async password => (await login(user.email, password)).status
				)
			);
			expect(logins.slice(0, 2).sort()).toEqual([200, 401]);
			expect(logins[2]).toBe(401);
		});

		it("replaces the password the admin just generated from a session opened with it", async () => {
			const user = await createUserWithPassword();
			const reset = await api()
				.post(`${ADMIN_USERS_PATH}/${user.id}/reset-password`)
				.set("Authorization", await adminAuthorization())
				.expect(200);
			const generated = (reset.body as { password: string }).password;
			const relogin = await login(user.email, generated);

			const response = await changePassword(
				bearer(accessTokenOf(relogin)),
				NEW_PASSWORD
			);

			expect(response.status).toBe(204);
			expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
			expectError(
				await login(user.email, generated),
				401,
				"INVALID_CREDENTIALS"
			);
		});
	});

	describe("wrong types and shapes", () => {
		it("rejects a null password", async () => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));

			const response = await api()
				.patch(PASSWORD_PATH)
				.set("Authorization", authorization)
				.send({ password: null });

			expectValidationError(response, ["password"]);
			expect((await storedUser(user.id)).password).toBe(user.password);
		});

		it.each(NON_STRING_VALUES)(
			"rejects %s as the password",
			async (_description, value) => {
				const user = await createUserWithPassword();
				const authorization = bearer(await signAccessToken(user.id));

				const response = await api()
					.patch(PASSWORD_PATH)
					.set("Authorization", authorization)
					.send({ password: value });

				expectValidationError(response, ["password"]);
				expect((await storedUser(user.id)).password).toBe(
					user.password
				);
			}
		);

		it("rejects a valid password sent as a number and keeps the current one", async () => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));

			const response = await changePassword(authorization, 12345678);

			expectValidationError(response, ["password"]);
			expect((await storedUser(user.id)).password).toBe(user.password);
		});

		it("rejects a body that is not valid JSON", async () => {
			const { authorization } = await createUserWithSession();

			const response = await api()
				.patch(PASSWORD_PATH)
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("{ password: 'x'");

			expectError(response, 400, "BAD_REQUEST");
		});

		it.each([
			["JSON null", "null"],
			["a JSON string", `"${NEW_PASSWORD}"`],
			["a JSON number", "12345678"]
		])("answers 400 for a body that is %s", async (_name, body) => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));

			const response = await api()
				.patch(PASSWORD_PATH)
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send(body);

			expectError(response, 400, "BAD_REQUEST");
			expect((await storedUser(user.id)).password).toBe(user.password);
		});

		it("rejects an array as the body and keeps the current password", async () => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));

			const response = await api()
				.patch(PASSWORD_PATH)
				.set("Authorization", authorization)
				.send([{ password: NEW_PASSWORD }]);

			expectValidationError(response, ["password"]);
			expect((await storedUser(user.id)).password).toBe(user.password);
		});

		it("answers 415 to a form encoded body and keeps the current password", async () => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));

			const response = await api()
				.patch(PASSWORD_PATH)
				.set("Authorization", authorization)
				.type("form")
				.send({ password: NEW_PASSWORD });

			expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
			expect((await storedUser(user.id)).password).toBe(user.password);
		});

		it("rejects an oversized password without a server error", async () => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));

			const response = await api()
				.patch(PASSWORD_PATH)
				.set("Authorization", authorization)
				.send({ password: "a".repeat(OVERSIZED_PASSWORD_LENGTH) });

			expectError(response, 413, "PAYLOAD_TOO_LARGE");
			expect((await storedUser(user.id)).password).toBe(user.password);
		});
	});

	describe("passwords as people type them", () => {
		it.each([
			["spaces around it", "  abcd1234  "],
			["spaces inside", "abcd 1234"],
			["an accent", "contraseña1"],
			["emojis", "password🚀🚀"],
			["cyrillic", "Приветмир123"],
			["japanese", "日本語のパスワード"],
			["SQL injection", "' OR '1'='1'; --"],
			["HTML", "<script>alert(1)</script>"],
			["a trailing newline", "abcd1234\n"],
			["a trailing tab", "abcd1234\t"],
			["a non-breaking space inside", "abcd\u00a01234"],
			["a zero-width space inside", "abcd\u200b1234"],
			["full-width letters and digits", "ａｂｃｄ１２３４"]
		])(
			"rejects a password with %s and keeps the current one",
			async (_case, password) => {
				const user = await createUserWithPassword();
				const authorization = bearer(await signAccessToken(user.id));

				const response = await api()
					.patch(PASSWORD_PATH)
					.set("Authorization", authorization)
					.send({ password });

				expectValidationError(response, ["password"]);
				expect((await storedUser(user.id)).password).toBe(
					user.password
				);
				expect((await login(user.email, DEFAULT_PASSWORD)).status).toBe(
					200
				);
			}
		);

		it("accepts a password written only in capitals and keeps its case", async () => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));

			const response = await changePassword(
				authorization,
				"ARRIENDOMARZO"
			);

			expect(response.status).toBe(204);
			expect((await login(user.email, "ARRIENDOMARZO")).status).toBe(200);
			expectError(
				await login(user.email, "arriendomarzo"),
				401,
				"INVALID_CREDENTIALS"
			);
		});
	});

	describe("manipulated URLs", () => {
		it("rejects the password sent in the query string and keeps the current one", async () => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));

			const response = await api()
				.patch(PASSWORD_PATH)
				.query({ password: NEW_PASSWORD })
				.set("Authorization", authorization);

			expectValidationError(response, ["password"]);
			expect((await storedUser(user.id)).password).toBe(user.password);
		});

		it.each([
			["another user's id", (other: User) => other.id],
			[
				"another user's id in upper case",
				(other: User) => other.id.toUpperCase()
			]
		])(
			"answers 404 and keeps both passwords for the path with %s",
			async (_name, segment) => {
				const user = await createUserWithPassword();
				const other = await createUserWithPassword();
				const authorization = bearer(await signAccessToken(user.id));

				const response = await api()
					.patch(`/v1/users/${segment(other)}/password`)
					.set("Authorization", authorization)
					.send({ password: NEW_PASSWORD });

				expectError(response, 404, "NOT_FOUND");
				expect((await storedUser(other.id)).password).toBe(
					other.password
				);
				expect((await storedUser(user.id)).password).toBe(
					user.password
				);
			}
		);

		it("changes the password through the path with a trailing slash", async () => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));

			const response = await api()
				.patch(`${PASSWORD_PATH}/`)
				.set("Authorization", authorization)
				.send({ password: NEW_PASSWORD });

			expect(response.status).toBe(204);
			expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
		});
	});

	describe("sessions that changed in between", () => {
		it("rejects the token of a deactivated user and keeps the password", async () => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));
			await usersRepository().softDelete(user.id);

			const response = await api()
				.patch(PASSWORD_PATH)
				.set("Authorization", authorization)
				.send({ password: NEW_PASSWORD });

			expectError(response, 401, "UNAUTHORIZED");
			expect((await storedUser(user.id)).password).toBe(user.password);
		});

		it("rejects the token of a deleted user", async () => {
			const authorization = await sessionOfDeletedUser();

			const response = await api()
				.patch(PASSWORD_PATH)
				.set("Authorization", authorization)
				.send({ password: NEW_PASSWORD });

			expectError(response, 401, "UNAUTHORIZED");
		});

		it("still changes the password after the admin removes the role", async () => {
			const user = await createUserWithPassword(DEFAULT_PASSWORD, {
				isAdmin: true
			});
			const authorization = bearer(await signAccessToken(user.id));
			await api()
				.patch(`${ADMIN_USERS_PATH}/${user.id}`)
				.set("Authorization", await adminAuthorization())
				.send({ isAdmin: false })
				.expect(200);

			const response = await changePassword(authorization, NEW_PASSWORD);

			expect(response.status).toBe(204);
			expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
		});

		it("changes the password again once the admin reactivates the account", async () => {
			const user = await createUserWithPassword();
			const authorization = bearer(await signAccessToken(user.id));
			const admin = await adminAuthorization();
			await api()
				.patch(`${ADMIN_USERS_PATH}/${user.id}/deactivate`)
				.set("Authorization", admin)
				.expect(204);
			const blocked = await changePassword(authorization, NEW_PASSWORD);
			await api()
				.patch(`${ADMIN_USERS_PATH}/${user.id}/reactivate`)
				.set("Authorization", admin)
				.expect(204);

			const response = await changePassword(authorization, NEW_PASSWORD);

			expectError(blocked, 401, "UNAUTHORIZED");
			expect(response.status).toBe(204);
			expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
		});
	});
});

function patchMe(authorization: string, body: object) {
	return api().patch(ME_PATH).set("Authorization", authorization).send(body);
}

function accessTokenOf(response: Response): string {
	return (response.body as { accessToken: string }).accessToken;
}

function expectEachChangeAppliedOrClosedByTheOther(
	responses: Response[]
): void {
	const statuses = responses.map(({ status }) => status);

	expect(statuses).toContain(204);
	for (const response of responses)
		if (response.status !== 204) expectError(response, 401, "UNAUTHORIZED");
}

function changePassword(authorization: string, password: unknown) {
	return api()
		.patch(PASSWORD_PATH)
		.set("Authorization", authorization)
		.send({ password });
}

async function adminAuthorization(): Promise<string> {
	const admin = await createUser({ isAdmin: true });

	return bearer(await signAccessToken(admin.id));
}

async function whileUserRowIsLocked(
	userId: string,
	send: () => Test,
	changeWhileLocked: (runner: QueryRunner) => Promise<void>
): Promise<Response> {
	const runner = testApp().get(DataSource).createQueryRunner();
	await runner.connect();
	try {
		await runner.startTransaction();
		await runner.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [
			userId
		]);
		const pending = send().then(response => response);
		await waitUntilARequestWaitsForALock();
		await changeWhileLocked(runner);
		await runner.commitTransaction();

		return await pending;
	} finally {
		if (runner.isTransactionActive) await runner.rollbackTransaction();
		await runner.release();
	}
}

async function waitUntilARequestWaitsForALock(): Promise<void> {
	for (let attempt = 0; attempt < LOCK_WAIT_ATTEMPTS; attempt++) {
		const [{ waiting }] = await testApp()
			.get(DataSource)
			.query<{ waiting: number }[]>(
				"SELECT count(*)::int AS waiting FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
			);
		if (waiting > 0) return;
		await new Promise(resolve =>
			setTimeout(resolve, LOCK_POLL_INTERVAL_MS)
		);
	}

	throw new Error("No request started waiting for the locked row");
}
