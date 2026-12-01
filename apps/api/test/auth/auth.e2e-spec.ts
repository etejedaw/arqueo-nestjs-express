import { JwtService } from "@nestjs/jwt";
import { compareSync } from "bcrypt";
import type { Response, Test } from "supertest";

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
	expectError,
	expectUnknownFields,
	expectValidationError,
	keysOf
} from "../helpers/http.helper";

const LOGIN_PATH = "/v1/auth/login";
const ME_PATH = "/v1/users/me";
const PERIODS_PATH = "/v1/periods";
const CODES_PATH = "/v1/sections/codes";
const ADMIN_USERS_PATH = "/v1/admin/users";
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const ADA_EMAIL = "ada@arqueo.local";
const INVALID_CREDENTIALS_MESSAGE = "The email or password is incorrect";
const MAX_BCRYPT_BYTES = 72;
const MAX_EMAIL_LOCAL_PART_LENGTH = 64;
const OVERSIZED_BODY_PASSWORD_LENGTH = 200_000;
const PARALLEL_LOGINS = 6;
const ISSUED_BEFORE_THE_CHANGE_MS = 60_000;
const INVALID_EMAILS = [
	"",
	"   ",
	"ada",
	"ada@",
	"@arqueo.local",
	"ada arqueo@local.cl",
	"ada@@arqueo.local"
];
const UNEXPECTED_MALFORMED_EMAILS = [
	"' OR 1=1 --",
	"<script>alert(1)</script>",
	"Привет@日本語"
];
const WRONG_TYPE_VALUES: Record<string, unknown[]> = {
	email: [9, true, null, [], [ADA_EMAIL], {}, { a: 1 }],
	password: [9, true, null, [], [DEFAULT_PASSWORD], {}, { a: 1 }, ""]
};
const INVALID_AUTHORIZATION_HEADERS: Record<string, (token: string) => string> =
	{
		"a Basic scheme": token => `Basic ${token}`,
		"a Token scheme": token => `Token ${token}`,
		"a lowercase bearer scheme": token => `bearer ${token}`,
		"an uppercase BEARER scheme": token => `BEARER ${token}`,
		"the token without a scheme": token => token,
		"two spaces between the scheme and the token": token =>
			`Bearer  ${token}`,
		"the scheme alone": () => "Bearer",
		"the scheme followed by a space": () => "Bearer ",
		"an empty header": () => "",
		"a blank header": () => "   "
	};

function loginRequest(body: unknown): Test {
	return api()
		.post(LOGIN_PATH)
		.send(body as object);
}

function meRequest(authorization?: string): Test {
	const request = api().get(ME_PATH);
	return authorization === undefined
		? request
		: request.set("Authorization", authorization);
}

function tokenOf(body: unknown): string {
	return (body as { accessToken: string }).accessToken;
}

function encodeSegment(value: object): string {
	return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function withDifferentCharacterAt(text: string, index: number): string {
	const replacement = text[index] === "A" ? "B" : "A";
	return text.slice(0, index) + replacement + text.slice(index + 1);
}

async function createAda(
	password = DEFAULT_PASSWORD,
	overrides: Parameters<typeof createUserWithPassword>[1] = {}
) {
	return await createUserWithPassword(
		password,
		Object.assign({ name: "Ada Lovelace", email: ADA_EMAIL }, overrides)
	);
}

useTestApp();

describe("POST /v1/auth/login", () => {
	describe("successful login", () => {
		it("answers 200 with only the access token", async () => {
			await createAda();

			const response = await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD
			});

			expect(response.status).toBe(200);
			expect(keysOf(response.body)).toEqual(["accessToken"]);
			expect(response.body).toEqual({
				accessToken: expect.any(String) as string
			});
			expect(tokenOf(response.body).split(".")).toHaveLength(3);
		});

		it("issues a token that identifies the user in GET /users/me", async () => {
			const ada = await createAda();

			const login = await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD
			});
			const me = await meRequest(bearer(tokenOf(login.body)));

			expect(me.status).toBe(200);
			expect(keysOf(me.body)).toEqual(["email", "id", "name", "role"]);
			expect(me.body).toEqual({
				id: ada.id,
				name: "Ada Lovelace",
				email: ADA_EMAIL,
				role: "user"
			});
		});

		it("signs a token whose subject is the user id", async () => {
			const ada = await createAda();

			const login = await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD
			});
			const payload = await testApp()
				.get(JwtService)
				.verifyAsync<{ sub: string }>(tokenOf(login.body));

			expect(payload.sub).toBe(ada.id);
		});

		it("never leaks the password hash or the admin flag", async () => {
			await createAda();

			const response = await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD
			});

			expect(JSON.stringify(response.body)).not.toContain("$2");
			expect(response.body).not.toHaveProperty("password");
			expect(response.body).not.toHaveProperty("isAdmin");
		});

		it("does not touch the stored password hash", async () => {
			const ada = await createAda();
			const before = (
				await usersRepository().findOneByOrFail({
					id: ada.id
				})
			).password;

			await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD
			});

			const after = await usersRepository().findOneByOrFail({
				id: ada.id
			});
			expect(after.password).toBe(before);
			expect(compareSync(DEFAULT_PASSWORD, after.password)).toBe(true);
		});

		it("lets an admin log in the same way", async () => {
			await createAda(DEFAULT_PASSWORD, { isAdmin: true });

			const login = await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD
			});
			const admin = await api()
				.get(ADMIN_USERS_PATH)
				.set("Authorization", bearer(tokenOf(login.body)));

			expect(login.status).toBe(200);
			expect(admin.status).toBe(200);
		});
	});

	describe("email normalization", () => {
		it("trims and lowercases the email before looking the account up", async () => {
			const ada = await createAda();

			const login = await loginRequest({
				email: "  ADA@Arqueo.Local ",
				password: DEFAULT_PASSWORD
			});
			const me = await meRequest(bearer(tokenOf(login.body)));

			expect(login.status).toBe(200);
			expect(me.body).toMatchObject({ id: ada.id, email: ADA_EMAIL });
		});

		it("trims tabs and newlines around the email", async () => {
			await createAda();

			const response = await loginRequest({
				email: `\t${ADA_EMAIL}\n`,
				password: DEFAULT_PASSWORD
			});

			expect(response.status).toBe(200);
		});

		it("does not alter the case of the password", async () => {
			await createAda("AbCdEf12");

			const response = await loginRequest({
				email: ADA_EMAIL,
				password: "abcdef12"
			});

			expectError(response, 401, "INVALID_CREDENTIALS");
		});
	});

	describe("invalid credentials", () => {
		it("answers 401 for a wrong password", async () => {
			await createAda();

			const response = await loginRequest({
				email: ADA_EMAIL,
				password: "not-the-password"
			});

			expect(response.status).toBe(401);
			expect(response.body).toEqual({
				statusCode: 401,
				code: "INVALID_CREDENTIALS",
				message: INVALID_CREDENTIALS_MESSAGE
			});
		});

		it("answers 401 for an email that does not exist", async () => {
			await createAda();

			const response = await loginRequest({
				email: "nobody@arqueo.local",
				password: DEFAULT_PASSWORD
			});

			expect(response.status).toBe(401);
			expect(response.body).toEqual({
				statusCode: 401,
				code: "INVALID_CREDENTIALS",
				message: INVALID_CREDENTIALS_MESSAGE
			});
		});

		it("answers 401 for a deactivated user even with the right password", async () => {
			await createAda(DEFAULT_PASSWORD, { deletedAt: new Date() });

			const response = await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD
			});

			expect(response.status).toBe(401);
			expect(response.body).toEqual({
				statusCode: 401,
				code: "INVALID_CREDENTIALS",
				message: INVALID_CREDENTIALS_MESSAGE
			});
		});

		it("answers the exact same 401 for a wrong password, an unknown email and a deactivated user", async () => {
			await createAda();
			await createUserWithPassword(DEFAULT_PASSWORD, {
				email: "off@arqueo.local",
				deletedAt: new Date()
			});

			const wrongPassword = await loginRequest({
				email: ADA_EMAIL,
				password: "wrong-password"
			});
			const unknownEmail = await loginRequest({
				email: "nobody@arqueo.local",
				password: DEFAULT_PASSWORD
			});
			const deactivated = await loginRequest({
				email: "off@arqueo.local",
				password: DEFAULT_PASSWORD
			});

			expect(wrongPassword.status).toBe(401);
			expect(unknownEmail.status).toBe(wrongPassword.status);
			expect(deactivated.status).toBe(wrongPassword.status);
			expect(unknownEmail.body).toEqual(wrongPassword.body);
			expect(deactivated.body).toEqual(wrongPassword.body);
		});

		it("logs in again once the deactivated user is reactivated", async () => {
			const ada = await createAda();
			await usersRepository().softDelete(ada.id);
			const blocked = await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD
			});

			await usersRepository().restore(ada.id);
			const allowed = await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD
			});

			expect(blocked.status).toBe(401);
			expect(allowed.status).toBe(200);
		});

		it("answers 401 for a user whose email only differs by a subdomain", async () => {
			await createAda();

			const response = await loginRequest({
				email: "ada@mail.arqueo.local",
				password: DEFAULT_PASSWORD
			});

			expectError(response, 401, "INVALID_CREDENTIALS");
		});

		it("answers 401 for the right password sent with another user's email", async () => {
			await createAda("ada-password-1");
			await createUserWithPassword("grace-password-2", {
				email: "grace@arqueo.local"
			});

			const response = await loginRequest({
				email: "grace@arqueo.local",
				password: "ada-password-1"
			});

			expectError(response, 401, "INVALID_CREDENTIALS");
		});
	});

	describe("invalid body", () => {
		it("answers 422 when email and password are both missing", async () => {
			const response = await loginRequest({});

			expectValidationError(response, ["email", "password"]);
		});

		it("answers 422 when the email is missing", async () => {
			const response = await loginRequest({ password: DEFAULT_PASSWORD });

			expectValidationError(response, ["email"]);
		});

		it("answers 422 when the password is missing", async () => {
			await createAda();

			const response = await loginRequest({ email: ADA_EMAIL });

			expectValidationError(response, ["password"]);
		});

		it.each(INVALID_EMAILS)(
			"answers 422 for the malformed email %j",
			async email => {
				const response = await loginRequest({
					email,
					password: DEFAULT_PASSWORD
				});

				expectValidationError(response, ["email"]);
			}
		);

		it("answers 422 when the password is an empty string", async () => {
			const response = await loginRequest({
				email: ADA_EMAIL,
				password: ""
			});

			expectValidationError(response, ["password"]);
		});

		it("answers 422 for extra fields", async () => {
			await createAda();

			const response = await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD,
				isAdmin: true
			});

			expectUnknownFields(response, ["isAdmin"]);
		});

		it("answers 415 for a plain text body", async () => {
			const response = await api()
				.post(LOGIN_PATH)
				.set("Content-Type", "text/plain")
				.send(`${ADA_EMAIL}:${DEFAULT_PASSWORD}`);

			expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
		});

		it("answers 415 for a form encoded body even with valid credentials", async () => {
			await createAda();

			const response = await api()
				.post(LOGIN_PATH)
				.type("form")
				.send({ email: ADA_EMAIL, password: DEFAULT_PASSWORD });

			expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
			expect(response.body).not.toHaveProperty("accessToken");
		});

		it("accepts a JSON body with charset", async () => {
			await createAda();

			const response = await api()
				.post(LOGIN_PATH)
				.set("Content-Type", "application/json; charset=utf-8")
				.send(
					JSON.stringify({
						email: ADA_EMAIL,
						password: DEFAULT_PASSWORD
					})
				);

			expect(response.status).toBe(200);
		});

		it("does not look the account up when validation fails", async () => {
			await createAda();

			const response = await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD,
				extra: "field"
			});

			expect(response.status).toBe(422);
			expect(response.body).not.toHaveProperty("accessToken");
		});
	});
});

describe("POST /v1/auth/login with unexpected input", () => {
	describe("double clicks and repeated logins", () => {
		it("answers 200 to several logins of the same user in parallel", async () => {
			await createAda();

			const responses = await Promise.all(
				Array.from({ length: PARALLEL_LOGINS }, () =>
					loginRequest({
						email: ADA_EMAIL,
						password: DEFAULT_PASSWORD
					})
				)
			);

			for (const response of responses) {
				expect(response.status).toBe(200);
				expect(keysOf(response.body)).toEqual(["accessToken"]);
			}
		});

		it("answers 200 to the same login sent twice in a row", async () => {
			await createAda();
			const body = { email: ADA_EMAIL, password: DEFAULT_PASSWORD };

			const first = await loginRequest(body);
			const second = await loginRequest(body);

			expect(first.status).toBe(200);
			expect(second.status).toBe(200);
		});

		it("lets the old token keep working after a new login", async () => {
			await createAda();
			const body = { email: ADA_EMAIL, password: DEFAULT_PASSWORD };

			const first = await loginRequest(body);
			await loginRequest(body);
			const me = await meRequest(bearer(tokenOf(first.body)));

			expect(me.status).toBe(200);
		});
	});

	describe("the email as people type it", () => {
		it.each([
			["non-breaking spaces", `\u00a0${ADA_EMAIL}\u00a0`],
			["a byte order mark", `\ufeff${ADA_EMAIL}`]
		])("logs in with an email pasted with %s", async (_name, email) => {
			const ada = await createAda();

			const login = await loginRequest({
				email,
				password: DEFAULT_PASSWORD
			});
			const me = await meRequest(bearer(tokenOf(login.body)));

			expect(login.status).toBe(200);
			expect(me.body).toMatchObject({ id: ada.id });
		});

		it("lowercases an email with ñ and accents typed in capitals", async () => {
			const user = await createUserWithPassword(DEFAULT_PASSWORD, {
				email: "peña.josé@arqueo.local"
			});

			const login = await loginRequest({
				email: "PEÑA.JOSÉ@ARQUEO.LOCAL",
				password: DEFAULT_PASSWORD
			});
			const me = await meRequest(bearer(tokenOf(login.body)));

			expect(login.status).toBe(200);
			expect(me.body).toMatchObject({ id: user.id });
		});

		it("does not find the account of an email typed with ñ when the user writes n", async () => {
			await createUserWithPassword(DEFAULT_PASSWORD, {
				email: "peña@arqueo.local"
			});

			const response = await loginRequest({
				email: "pena@arqueo.local",
				password: DEFAULT_PASSWORD
			});

			expectError(response, 401, "INVALID_CREDENTIALS");
		});

		it("logs in with an email whose local part has the maximum length", async () => {
			const email = `${"a".repeat(MAX_EMAIL_LOCAL_PART_LENGTH)}@arqueo.local`;
			await createUserWithPassword(DEFAULT_PASSWORD, { email });

			const response = await loginRequest({
				email,
				password: DEFAULT_PASSWORD
			});

			expect(response.status).toBe(200);
		});

		it("answers 422 for an email whose local part is one character too long", async () => {
			const response = await loginRequest({
				email: `${"a".repeat(MAX_EMAIL_LOCAL_PART_LENGTH + 1)}@arqueo.local`,
				password: DEFAULT_PASSWORD
			});

			expectValidationError(response, ["email"]);
		});

		it.each(UNEXPECTED_MALFORMED_EMAILS)(
			"answers 422 for the malformed email %j",
			async email => {
				const response = await loginRequest({
					email,
					password: DEFAULT_PASSWORD
				});

				expectValidationError(response, ["email"]);
			}
		);
	});

	describe("the password as people type it", () => {
		it.each([
			["leading spaces", ` ${DEFAULT_PASSWORD}`],
			["trailing spaces", `${DEFAULT_PASSWORD} `],
			["spaces on both sides", `  ${DEFAULT_PASSWORD}  `],
			["a trailing newline", `${DEFAULT_PASSWORD}\n`],
			["a trailing tab", `${DEFAULT_PASSWORD}\t`]
		])(
			"does not trim the password: %s answers 401",
			async (_name, password) => {
				await createAda();

				const response = await loginRequest({
					email: ADA_EMAIL,
					password
				});

				expectError(response, 401, "INVALID_CREDENTIALS");
				expect(response.body).toMatchObject({
					message: INVALID_CREDENTIALS_MESSAGE
				});
			}
		);

		it("accepts a password that really has spaces around it", async () => {
			await createAda("  spaced pass  ");

			const exact = await loginRequest({
				email: ADA_EMAIL,
				password: "  spaced pass  "
			});
			const trimmed = await loginRequest({
				email: ADA_EMAIL,
				password: "spaced pass"
			});

			expect(exact.status).toBe(200);
			expectError(trimmed, 401, "INVALID_CREDENTIALS");
		});

		it("treats SQL and HTML in the password as plain text", async () => {
			await createAda();

			for (const password of [
				"' OR '1'='1",
				"'; DROP TABLE users; --",
				"<script>alert(1)</script>"
			]) {
				const response = await loginRequest({
					email: ADA_EMAIL,
					password
				});
				expectError(response, 401, "INVALID_CREDENTIALS");
			}

			expect(await usersRepository().count()).toBe(1);
		});

		it("logs in with a password made of emoji and other alphabets", async () => {
			await createAda("Привет日本語🔑");

			const response = await loginRequest({
				email: ADA_EMAIL,
				password: "Привет日本語🔑"
			});

			expect(response.status).toBe(200);
		});

		it("ignores everything past the 72nd byte, as bcrypt does today", async () => {
			const stored = "a".repeat(MAX_BCRYPT_BYTES);
			await createAda(stored);

			const exact = await loginRequest({
				email: ADA_EMAIL,
				password: stored
			});
			const withExtraTail = await loginRequest({
				email: ADA_EMAIL,
				password: `${stored}-this tail is never compared`
			});
			const differentBeforeLimit = await loginRequest({
				email: ADA_EMAIL,
				password: `b${stored.slice(1)}`
			});

			expect(exact.status).toBe(200);
			expect(withExtraTail.status).toBe(200);
			expectError(differentBeforeLimit, 401, "INVALID_CREDENTIALS");
		});

		it("counts bytes, not characters, when the password has multibyte characters", async () => {
			const stored = "ñ".repeat(36);
			await createAda(stored);

			const withExtraTail = await loginRequest({
				email: ADA_EMAIL,
				password: `${stored}ñññ`
			});
			const differentInsideLimit = await loginRequest({
				email: ADA_EMAIL,
				password: `${"ñ".repeat(35)}n`
			});

			expect(Buffer.byteLength(stored)).toBe(MAX_BCRYPT_BYTES);
			expect(withExtraTail.status).toBe(200);
			expectError(differentInsideLimit, 401, "INVALID_CREDENTIALS");
		});

		it("answers 401, not 500, for a very long wrong password", async () => {
			await createAda();

			const response = await loginRequest({
				email: ADA_EMAIL,
				password: "x".repeat(50_000)
			});

			expectError(response, 401, "INVALID_CREDENTIALS");
		});

		it("answers 413 for a password over the body size limit without opening a session", async () => {
			await createAda();

			const response = await loginRequest({
				email: ADA_EMAIL,
				password: "a".repeat(OVERSIZED_BODY_PASSWORD_LENGTH)
			});

			expectError(response, 413, "PAYLOAD_TOO_LARGE");
			expect(refreshCookieHeaderOf(response)).toBeUndefined();
		});
	});

	describe("wrong types and shapes", () => {
		it.each(
			Object.entries(WRONG_TYPE_VALUES).flatMap(([field, values]) =>
				values.map(value => [field, value] as const)
			)
		)("answers 422 when %s is %j", async (field, value) => {
			await createAda();
			const body: Record<string, unknown> = {
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD,
				[field]: value
			};

			const response = await loginRequest(body);

			expectValidationError(response, [field]);
		});

		it.each([
			["a huge number", 1e308],
			["a negative number", -1],
			["a decimal", 0.5],
			["a numeric string", "12345678"]
		])("answers 422 when the email is %s", async (_name, email) => {
			const response = await loginRequest({
				email,
				password: DEFAULT_PASSWORD
			});

			expectValidationError(response, ["email"]);
		});

		it("answers 422 when the right password is sent as a number instead of text", async () => {
			await createAda("12345678");

			const asNumber = await loginRequest({
				email: ADA_EMAIL,
				password: 12345678
			});
			const asText = await loginRequest({
				email: ADA_EMAIL,
				password: "12345678"
			});

			expectValidationError(asNumber, ["password"]);
			expect(asText.status).toBe(200);
		});

		it("answers 422 for an empty body", async () => {
			const response = await api().post(LOGIN_PATH);

			expectValidationError(response, ["email", "password"]);
		});

		it("answers 422 for an empty JSON body", async () => {
			const response = await api()
				.post(LOGIN_PATH)
				.set("Content-Type", "application/json")
				.send("");

			expectValidationError(response, ["email", "password"]);
		});

		it("answers 422 for a body that is a JSON array", async () => {
			const response = await api()
				.post(LOGIN_PATH)
				.set("Content-Type", "application/json")
				.send(
					JSON.stringify([
						{ email: ADA_EMAIL, password: DEFAULT_PASSWORD }
					])
				);

			expectError(response, 422, "VALIDATION_FAILED");
		});

		it.each([
			["JSON null", "null"],
			["a JSON string", '"ada@arqueo.local"'],
			["a JSON number", "42"],
			["JSON true", "true"]
		])("answers 400 for a body that is %s", async (_name, body) => {
			const response = await api()
				.post(LOGIN_PATH)
				.set("Content-Type", "application/json")
				.send(body);

			expectError(response, 400, "BAD_REQUEST");
		});

		it("answers 400 for broken JSON", async () => {
			const response = await api()
				.post(LOGIN_PATH)
				.set("Content-Type", "application/json")
				.send('{"email": "ada@arqueo.local", "password": ');

			expectError(response, 400, "BAD_REQUEST");
		});

		it("answers 400 for JSON with single quotes", async () => {
			const response = await api()
				.post(LOGIN_PATH)
				.set("Content-Type", "application/json")
				.send("{'email': 'ada@arqueo.local'}");

			expectError(response, 400, "BAD_REQUEST");
		});

		it("keeps working after a request with broken JSON", async () => {
			await createAda();
			await api()
				.post(LOGIN_PATH)
				.set("Content-Type", "application/json")
				.send("{");

			const response = await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD
			});

			expect(response.status).toBe(200);
		});
	});

	describe("manipulated URLs", () => {
		it("answers 422 when the credentials travel in the query string", async () => {
			await createAda();

			const response = await api()
				.post(LOGIN_PATH)
				.query({ email: ADA_EMAIL, password: DEFAULT_PASSWORD });

			expectValidationError(response, ["email", "password"]);
			expect(response.body).not.toHaveProperty("accessToken");
		});

		it("logs in through the path with a trailing slash", async () => {
			await createAda();

			const response = await api()
				.post(`${LOGIN_PATH}/`)
				.send({ email: ADA_EMAIL, password: DEFAULT_PASSWORD });

			expect(response.status).toBe(200);
		});

		it.each([
			["without the version", "/auth/login"],
			["with a version that does not exist", "/v2/auth/login"],
			["with a double slash", "/v1//auth/login"],
			["with an encoded slash", "/v1/auth%2Flogin"]
		])("answers 404 for the path %s", async (_name, path) => {
			await createAda();

			const response = await api()
				.post(path)
				.send({ email: ADA_EMAIL, password: DEFAULT_PASSWORD });

			expectError(response, 404, "NOT_FOUND");
			expect(refreshCookieHeaderOf(response)).toBeUndefined();
		});

		it("answers 404 to a GET with the credentials in the query string", async () => {
			await createAda();

			const response = await api()
				.get(LOGIN_PATH)
				.query({ email: ADA_EMAIL, password: DEFAULT_PASSWORD });

			expectError(response, 404, "NOT_FOUND");
		});
	});

	describe("sessions that changed in between", () => {
		it("logs in as the owner of the credentials even with another user's session in the header", async () => {
			const ada = await createAda();
			const other = await createUserWithSession({ isAdmin: true });

			const login = await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD
			}).set("Authorization", other.authorization);
			const me = await meRequest(bearer(tokenOf(login.body)));

			expect(login.status).toBe(200);
			expect(me.body).toMatchObject({ id: ada.id });
		});

		it("answers 401 to the old password right after the admin resets it, and 200 to the new one", async () => {
			const ada = await createAda();
			const generated = await resetPasswordAsAdmin(ada.id);

			const oldPassword = await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD
			});
			const newPassword = await loginRequest({
				email: ADA_EMAIL,
				password: generated
			});

			expectError(oldPassword, 401, "INVALID_CREDENTIALS");
			expect(newPassword.status).toBe(200);
		});

		it("answers 401 right after the admin deactivates the account, and 200 once reactivated", async () => {
			const ada = await createAda();
			const { authorization } = await createUserWithSession({
				isAdmin: true
			});
			await api()
				.patch(`${ADMIN_USERS_PATH}/${ada.id}/deactivate`)
				.set("Authorization", authorization)
				.expect(204);

			const blocked = await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD
			});
			await api()
				.patch(`${ADMIN_USERS_PATH}/${ada.id}/reactivate`)
				.set("Authorization", authorization)
				.expect(204);
			const allowed = await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD
			});

			expectError(blocked, 401, "INVALID_CREDENTIALS");
			expect(allowed.status).toBe(200);
		});

		it("answers 401 to the email of an account the admin just deleted", async () => {
			const ada = await createAda();
			const { authorization } = await createUserWithSession({
				isAdmin: true
			});
			await api()
				.delete(`${ADMIN_USERS_PATH}/${ada.id}`)
				.set("Authorization", authorization)
				.expect(204);

			const response = await loginRequest({
				email: ADA_EMAIL,
				password: DEFAULT_PASSWORD
			});

			expectError(response, 401, "INVALID_CREDENTIALS");
		});

		it("ends with one valid password when the user logs in while the admin resets it", async () => {
			const ada = await createAda();
			const { authorization } = await createUserWithSession({
				isAdmin: true
			});

			const [login, reset] = await Promise.all([
				loginRequest({ email: ADA_EMAIL, password: DEFAULT_PASSWORD }),
				api()
					.post(`${ADMIN_USERS_PATH}/${ada.id}/reset-password`)
					.set("Authorization", authorization)
			]);

			expect([200, 401]).toContain(login.status);
			expect(reset.status).toBe(200);
			const generated = (reset.body as { password: string }).password;
			expectError(
				await loginRequest({
					email: ADA_EMAIL,
					password: DEFAULT_PASSWORD
				}),
				401,
				"INVALID_CREDENTIALS"
			);
			expect(
				(await loginRequest({ email: ADA_EMAIL, password: generated }))
					.status
			).toBe(200);
		});
	});
});

describe("session guard on GET /v1/users/me", () => {
	it("answers 200 with a valid token", async () => {
		const { user, authorization } = await createUserWithSession();

		const response = await meRequest(authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({
			id: user.id,
			name: user.name,
			email: user.email,
			role: "user"
		});
	});

	it("answers 401 without the Authorization header", async () => {
		const response = await meRequest();

		expect(response.status).toBe(401);
		expect(response.body).toEqual({
			statusCode: 401,
			code: "UNAUTHORIZED",
			message:
				"Your session has expired or is invalid. Please log in again"
		});
	});

	it.each(Object.entries(INVALID_AUTHORIZATION_HEADERS))(
		"answers 401 for %s",
		async (_name, build) => {
			const { user } = await createUserWithSession();
			const token = await signAccessToken(user.id);

			const response = await meRequest(build(token));

			expectError(response, 401, "UNAUTHORIZED");
		}
	);

	it.each([
		["a plain word", "garbage"],
		["a single dot", "."],
		["two dots", ".."],
		["two segments", "aaa.bbb"],
		["three segments of letters", "aaa.bbb.ccc"],
		["a string with a null character", "abc\u0000def"],
		["the word null", "null"],
		["the word undefined", "undefined"],
		["a JSON object", '{"sub":"x"}'],
		["an emoji", "🔑"],
		["a very long string", "a".repeat(10_000)]
	])("answers 401 for a malformed token: %s", async (_name, token) => {
		const response = await api()
			.get(ME_PATH)
			.set("Authorization", `Bearer ${encodeURIComponent(token)}`);

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("answers 401 for a token signed with another secret", async () => {
		const user = await createUser();
		const token = await signAccessToken(user.id, {
			secret: "another-secret-entirely"
		});

		const response = await meRequest(bearer(token));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("answers 401 for an expired token", async () => {
		const user = await createUser();
		const token = await signAccessToken(user.id, { expiresIn: -10 });

		const response = await meRequest(bearer(token));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("answers 401 once a short lived token expires", async () => {
		const user = await createUser();
		const token = await signAccessToken(user.id, { expiresIn: 1 });
		const beforeExpiring = await meRequest(bearer(token));

		await new Promise(resolve => setTimeout(resolve, 2100));
		const afterExpiring = await meRequest(bearer(token));

		expect(beforeExpiring.status).toBe(200);
		expectError(afterExpiring, 401, "UNAUTHORIZED");
	});

	it("answers 401 when one character of the payload changes", async () => {
		const user = await createUser();
		const [header, payload, signature] = (
			await signAccessToken(user.id)
		).split(".");
		const tampered = [
			header,
			withDifferentCharacterAt(payload, 10),
			signature
		].join(".");

		const response = await meRequest(bearer(tampered));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("answers 401 when one character of the signature changes", async () => {
		const user = await createUser();
		const [header, payload, signature] = (
			await signAccessToken(user.id)
		).split(".");
		const tampered = [
			header,
			payload,
			withDifferentCharacterAt(signature, 5)
		].join(".");

		const response = await meRequest(bearer(tampered));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("answers 401 when the payload names another user but keeps the old signature", async () => {
		const user = await createUser();
		const victim = await createUser();
		const [header, , signature] = (await signAccessToken(user.id)).split(
			"."
		);
		const forged = [
			header,
			encodeSegment({ sub: victim.id, iat: 1, exp: 4_102_444_800 }),
			signature
		].join(".");

		const response = await meRequest(bearer(forged));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("answers 401 for an unsigned token with the none algorithm", async () => {
		const user = await createUser();
		const unsigned = [
			encodeSegment({ alg: "none", typ: "JWT" }),
			encodeSegment({ sub: user.id, exp: 4_102_444_800 }),
			""
		].join(".");

		const response = await meRequest(bearer(unsigned));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("answers 401 for a token without a subject", async () => {
		const token = await testApp().get(JwtService).signAsync({});

		const response = await meRequest(bearer(token));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it.each([
		["a number", 9],
		["a non UUID string", "abc"],
		["an object", { id: 1 }],
		["null", null]
	])("answers 401 for a token whose subject is %s", async (_name, sub) => {
		const token = await testApp()
			.get(JwtService)
			.signAsync({ sub } as object);

		const response = await meRequest(bearer(token));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("answers 401 for a user that never existed", async () => {
		const token = await signAccessToken(UNKNOWN_ID);

		const response = await meRequest(bearer(token));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("answers the same 401 body for every kind of invalid session", async () => {
		const user = await createUser();
		const bodies = [
			(await meRequest()).body,
			(await meRequest("Bearer garbage")).body,
			(
				await meRequest(
					bearer(await signAccessToken(user.id, { expiresIn: -10 }))
				)
			).body,
			(await meRequest(bearer(await signAccessToken(UNKNOWN_ID)))).body
		] as unknown[];

		for (const body of bodies) expect(body).toEqual(bodies[0]);
	});

	it("reads the user's current data on every request", async () => {
		const { user, authorization } = await createUserWithSession();
		await usersRepository().update(user.id, { name: "Renamed" });

		const response = await meRequest(authorization);

		expect(response.body).toMatchObject({ id: user.id, name: "Renamed" });
	});
});

describe("session guard on GET /v1/users/me with unexpected input", () => {
	it("serves several parallel requests with the same token", async () => {
		const { authorization } = await createUserWithSession();

		const responses = await Promise.all(
			Array.from({ length: PARALLEL_LOGINS }, () =>
				meRequest(authorization)
			)
		);

		for (const response of responses) expect(response.status).toBe(200);
	});

	it("answers 401 on a protected endpoint with a mix of valid and invalid sessions in parallel", async () => {
		const { authorization } = await createUserWithSession();

		const responses = await Promise.all([
			meRequest(authorization),
			meRequest("Bearer garbage"),
			meRequest(authorization),
			meRequest()
		]);

		expect(responses.map(({ status }) => status)).toEqual([
			200, 401, 200, 401
		]);
	});

	it.each([
		["the token followed by another word", (token: string) => `${token} x`],
		["the token repeated", (token: string) => `${token} ${token}`]
	])(
		"answers 401 for an Authorization header with %s",
		async (_name, build) => {
			const user = await createUser();
			const token = await signAccessToken(user.id);

			const response = await meRequest(`Bearer ${build(token)}`);

			expectError(response, 401, "UNAUTHORIZED");
		}
	);

	it("answers 401 for a truncated token", async () => {
		const user = await createUser();
		const token = await signAccessToken(user.id);

		const response = await meRequest(bearer(token.slice(0, -5)));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("answers 401 for the token sent in the query string instead of the header", async () => {
		const user = await createUser();
		const token = await signAccessToken(user.id);

		const response = await api()
			.get(ME_PATH)
			.query({ access_token: token, token });

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("answers 401 for the token sent in a cookie instead of the header", async () => {
		const user = await createUser();
		const token = await signAccessToken(user.id);

		const response = await api()
			.get(ME_PATH)
			.set("Cookie", `access_token=${token}; Authorization=${token}`);

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("answers 401 for a user deleted from the database", async () => {
		const { user, authorization } = await createUserWithSession();
		const before = await meRequest(authorization);

		await usersRepository().delete(user.id);
		const after = await meRequest(authorization);

		expect(before.status).toBe(200);
		expectError(after, 401, "UNAUTHORIZED");
	});

	it("answers 401 for a user deactivated after the token was issued", async () => {
		const { user, authorization } = await createUserWithSession();
		const before = await meRequest(authorization);

		await usersRepository().softDelete(user.id);
		const after = await meRequest(authorization);

		expect(before.status).toBe(200);
		expectError(after, 401, "UNAUTHORIZED");
	});

	it("accepts the token again when the user is reactivated", async () => {
		const { user, authorization } = await createUserWithSession();
		await usersRepository().softDelete(user.id);
		const blocked = await meRequest(authorization);

		await usersRepository().restore(user.id);
		const allowed = await meRequest(authorization);

		expectError(blocked, 401, "UNAUTHORIZED");
		expect(allowed.status).toBe(200);
	});

	it("answers 401 right after the admin deletes the user through the admin endpoint", async () => {
		const { user, authorization } = await createUserWithSession();
		const admin = await createUserWithSession({ isAdmin: true });
		await api()
			.delete(`${ADMIN_USERS_PATH}/${user.id}`)
			.set("Authorization", admin.authorization)
			.expect(204);

		const response = await meRequest(authorization);

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("answers 401 to a token issued before the admin reset the password", async () => {
		const user = await createUser();
		const authorization = bearer(
			await signAccessToken(user.id, {
				issuedAt: new Date(Date.now() - ISSUED_BEFORE_THE_CHANGE_MS)
			})
		);
		await resetPasswordAsAdmin(user.id);

		const response = await meRequest(authorization);

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("accepts a token issued after the admin reset the password", async () => {
		const ada = await createAda();
		const generated = await resetPasswordAsAdmin(ada.id);
		const login = await loginRequest({
			email: ADA_EMAIL,
			password: generated
		});

		const response = await meRequest(bearer(tokenOf(login.body)));

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({ id: ada.id });
	});
});

describe("permissions guard", () => {
	interface AdminRequest {
		readonly name: string;
		readonly build: (id: string) => Test;
		readonly successStatus: number;
	}

	const adminRequests: AdminRequest[] = [
		{
			name: "POST /admin/users",
			build: () =>
				api().post(ADMIN_USERS_PATH).send({
					name: "Grace Hopper",
					email: "grace@arqueo.local",
					isAdmin: false
				}),
			successStatus: 201
		},
		{
			name: "GET /admin/users",
			build: () => api().get(ADMIN_USERS_PATH),
			successStatus: 200
		},
		{
			name: "GET /admin/users/:id",
			build: id => api().get(`${ADMIN_USERS_PATH}/${id}`),
			successStatus: 200
		},
		{
			name: "PATCH /admin/users/:id",
			build: id =>
				api()
					.patch(`${ADMIN_USERS_PATH}/${id}`)
					.send({ name: "Renamed" }),
			successStatus: 200
		},
		{
			name: "POST /admin/users/:id/reset-password",
			build: id => api().post(`${ADMIN_USERS_PATH}/${id}/reset-password`),
			successStatus: 200
		},
		{
			name: "PATCH /admin/users/:id/deactivate",
			build: id => api().patch(`${ADMIN_USERS_PATH}/${id}/deactivate`),
			successStatus: 204
		},
		{
			name: "PATCH /admin/users/:id/reactivate",
			build: id => api().patch(`${ADMIN_USERS_PATH}/${id}/reactivate`),
			successStatus: 204
		},
		{
			name: "DELETE /admin/users/:id",
			build: id => api().delete(`${ADMIN_USERS_PATH}/${id}`),
			successStatus: 204
		}
	];

	describe.each(adminRequests)("$name", ({ build, successStatus }) => {
		it("answers 403 to a regular user", async () => {
			const { authorization } = await createUserWithSession();
			const target = await createUser();

			const response = await build(target.id).set(
				"Authorization",
				authorization
			);

			expect(response.status).toBe(403);
			expect(response.body).toEqual({
				statusCode: 403,
				code: "FORBIDDEN",
				message: "You do not have permission to perform this action"
			});
		});

		it("answers 403 to a regular user before validating ids or bodies", async () => {
			const { authorization } = await createUserWithSession();

			const response = await build("not-a-uuid").set(
				"Authorization",
				authorization
			);

			expectError(response, 403, "FORBIDDEN");
		});

		it("answers 401 without a session", async () => {
			const target = await createUser();

			const response = await build(target.id);

			expectError(response, 401, "UNAUTHORIZED");
		});

		it("answers 401 with an expired admin token", async () => {
			const admin = await createUser({ isAdmin: true });
			const target = await createUser();
			const token = await signAccessToken(admin.id, { expiresIn: -10 });

			const response = await build(target.id).set(
				"Authorization",
				bearer(token)
			);

			expectError(response, 401, "UNAUTHORIZED");
		});

		it("lets an admin through", async () => {
			const { authorization } = await createUserWithSession({
				isAdmin: true
			});
			const target = await createUser();

			const response = await build(target.id).set(
				"Authorization",
				authorization
			);

			expect(response.status).toBe(successStatus);
		});
	});

	it("does not change anything when a regular user tries to create an admin", async () => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.post(ADMIN_USERS_PATH)
			.set("Authorization", authorization)
			.send({
				name: "Mallory",
				email: "mallory@arqueo.local",
				isAdmin: true
			});

		expectError(response, 403, "FORBIDDEN");
		expect(await usersRepository().count()).toBe(1);
	});

	it("does not let a regular user promote itself through the admin endpoint", async () => {
		const { user, authorization } = await createUserWithSession();

		const response = await api()
			.patch(`${ADMIN_USERS_PATH}/${user.id}`)
			.set("Authorization", authorization)
			.send({ isAdmin: true });

		const stored = await usersRepository().findOneByOrFail({ id: user.id });
		expectError(response, 403, "FORBIDDEN");
		expect(stored.isAdmin).toBe(false);
	});

	it("does not let a regular user promote itself through its own profile", async () => {
		const { user, authorization } = await createUserWithSession();

		const response = await api()
			.patch(ME_PATH)
			.set("Authorization", authorization)
			.send({ isAdmin: true });

		const stored = await usersRepository().findOneByOrFail({ id: user.id });
		expectError(response, 422, "VALIDATION_FAILED");
		expect(stored.isAdmin).toBe(false);
	});

	it("lets a regular user read its own profile", async () => {
		const { user, authorization } = await createUserWithSession();

		const response = await meRequest(authorization);

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({ id: user.id });
	});

	it("lets a regular user list its periods", async () => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual([]);
	});

	it("lets a regular user read the section codes", async () => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.get(CODES_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(Array.isArray(response.body)).toBe(true);
	});

	it("lets an admin use the regular endpoints too", async () => {
		const { authorization } = await createUserWithSession({
			isAdmin: true
		});

		const responses = await Promise.all(
			[ME_PATH, PERIODS_PATH, CODES_PATH].map(path =>
				api().get(path).set("Authorization", authorization)
			)
		);

		for (const response of responses) expect(response.status).toBe(200);
	});

	it("answers 403 on the next request when the admin flag is removed in the database", async () => {
		const { user, authorization } = await createUserWithSession({
			isAdmin: true
		});
		const before = await api()
			.get(ADMIN_USERS_PATH)
			.set("Authorization", authorization);

		await usersRepository().update(user.id, { isAdmin: false });
		const after = await api()
			.get(ADMIN_USERS_PATH)
			.set("Authorization", authorization);
		const stillMe = await meRequest(authorization);

		expect(before.status).toBe(200);
		expectError(after, 403, "FORBIDDEN");
		expect(stillMe.status).toBe(200);
	});

	it("answers 200 on the next request when the admin flag is granted in the database", async () => {
		const { user, authorization } = await createUserWithSession();
		const before = await api()
			.get(ADMIN_USERS_PATH)
			.set("Authorization", authorization);

		await usersRepository().update(user.id, { isAdmin: true });
		const after = await api()
			.get(ADMIN_USERS_PATH)
			.set("Authorization", authorization);

		expectError(before, 403, "FORBIDDEN");
		expect(after.status).toBe(200);
	});

	it("answers 401 to an admin deactivated after the token was issued", async () => {
		const { user, authorization } = await createUserWithSession({
			isAdmin: true
		});
		await createUser({ isAdmin: true });

		await usersRepository().softDelete(user.id);
		const response = await api()
			.get(ADMIN_USERS_PATH)
			.set("Authorization", authorization);

		expectError(response, 401, "UNAUTHORIZED");
	});
});

async function resetPasswordAsAdmin(userId: string): Promise<string> {
	const admin = await createUserWithSession({ isAdmin: true });
	const response = await api()
		.post(`${ADMIN_USERS_PATH}/${userId}/reset-password`)
		.set("Authorization", admin.authorization)
		.expect(200);

	return (response.body as { password: string }).password;
}

function refreshCookieHeaderOf(response: Response): string | undefined {
	const header = response.headers["set-cookie"] as unknown;
	const cookies = Array.isArray(header) ? (header as string[]) : [];

	return cookies.find(cookie => cookie.startsWith("refresh_token="));
}
