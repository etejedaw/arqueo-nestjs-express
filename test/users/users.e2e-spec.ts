import { compareSync } from "bcrypt";
import { Response } from "supertest";

import { api, useTestApp } from "../helpers/app.helper";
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
	expectError,
	expectUnknownFields,
	expectValidationError,
	keysOf
} from "../helpers/http.helper";

const ME_PATH = "/v1/users/me";
const PASSWORD_PATH = "/v1/users/me/password";
const LOGIN_PATH = "/v1/auth/login";
const USER_RESPONSE_KEYS = ["email", "id", "name"];
const MAX_NAME_LENGTH = 80;
const NEW_PASSWORD = "Arriendo475000";
const WRONG_SECRET = "another-secret-that-is-not-the-app-one";
const OVERSIZED_PASSWORD_LENGTH = 200_000;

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
			email: "ada@arqueo.test"
		});
		expect(keysOf(response.body)).toEqual(USER_RESPONSE_KEYS);
	});

	it("does not expose the role, the password or any other column of an admin", async () => {
		const { authorization } = await createUserWithSession({
			isAdmin: true
		});

		const response = await api()
			.get(ME_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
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
			email: "ada@arqueo.test"
		});
		expect(keysOf(response.body)).toEqual(USER_RESPONSE_KEYS);
		expect((await storedUser(user.id)).name).toBe("Ada King");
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
			email: "same@arqueo.test"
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

		expect(response.status).toBeLessThan(500);
		expect(response.status).toBeGreaterThanOrEqual(400);
		expect((await storedUser(user.id)).name).toBe("Original");
	});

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

	it("keeps the current token working after the change", async () => {
		const user = await createUserWithPassword();
		const authorization = bearer(await signAccessToken(user.id));

		await api()
			.patch(PASSWORD_PATH)
			.set("Authorization", authorization)
			.send({ password: NEW_PASSWORD });
		const response = await api()
			.get(ME_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
	});

	it.each([
		["the shape of a generated password", "9f3a0c7e"],
		["exactly 8 characters", "abcd1234"],
		["only digits", "12345678"],
		["upper and lower case letters", "ArriendoMarzo"],
		["many characters", "a1".repeat(30)]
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
		["spaces around it", "  abcd1234  "],
		["spaces inside", "abcd 1234"],
		["a hyphen", "arriendo-marzo"],
		["only symbols", "!!!!!!!!"],
		["an accent", "contraseña1"],
		["emojis", "password🚀🚀"],
		["cyrillic", "Приветмир123"],
		["japanese", "日本語のパスワード"],
		["SQL injection", "' OR '1'='1'; --"],
		["HTML", "<script>alert(1)</script>"]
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
			expect((await storedUser(user.id)).password).toBe(user.password);
		}
	);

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

	it("rejects a body that is not valid JSON", async () => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.patch(PASSWORD_PATH)
			.set("Authorization", authorization)
			.set("Content-Type", "application/json")
			.send("{ password: 'x'");

		expectError(response, 400, "BAD_REQUEST");
	});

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

	it("rejects an oversized password without a server error", async () => {
		const user = await createUserWithPassword();
		const authorization = bearer(await signAccessToken(user.id));

		const response = await api()
			.patch(PASSWORD_PATH)
			.set("Authorization", authorization)
			.send({ password: "a".repeat(OVERSIZED_PASSWORD_LENGTH) });

		expect(response.status).toBeGreaterThanOrEqual(400);
		expect(response.status).toBeLessThan(500);
		expect((await storedUser(user.id)).password).toBe(user.password);
	});

	it("never answers a server error when two changes run at the same time", async () => {
		const user = await createUserWithPassword();
		const authorization = bearer(await signAccessToken(user.id));
		const passwords = ["FirstNewPassword1", "SecondNewPassword2"];

		const responses = await Promise.all(
			passwords.map(
				async password =>
					await api()
						.patch(PASSWORD_PATH)
						.set("Authorization", authorization)
						.send({ password })
			)
		);

		expect(responses.map(({ status }) => status)).toEqual([204, 204]);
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

	it("keeps the last password after two sequential changes", async () => {
		const user = await createUserWithPassword();
		const authorization = bearer(await signAccessToken(user.id));

		for (const password of ["first-new-password", NEW_PASSWORD])
			await api()
				.patch(PASSWORD_PATH)
				.set("Authorization", authorization)
				.send({ password });

		expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
		expectError(
			await login(user.email, "first-new-password"),
			401,
			"INVALID_CREDENTIALS"
		);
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
});
