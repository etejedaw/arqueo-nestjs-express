import { Logger } from "@nestjs/common";
import type { Response } from "supertest";
import { DataSource } from "typeorm";

import { InitialAdminService } from "../../src/admin/initial-admin.service";
import { Period } from "../../src/periods/entities/period.entity";
import { Section } from "../../src/sections/entities/section.entity";
import { Transaction } from "../../src/transactions/entities/transaction.entity";
import { User } from "../../src/users/entities/user.entity";
import { api, testApp, useTestApp } from "../helpers/app.helper";
import {
	bearer,
	createUserWithSession,
	signAccessToken
} from "../helpers/auth.helper";
import {
	createPeriod,
	createSection,
	createTransaction,
	createUser,
	createUserWithPassword,
	DEFAULT_PASSWORD,
	periodsOf,
	sectionsOf,
	usersRepository
} from "../helpers/factories.helper";
import {
	expectError,
	expectUnknownFields,
	expectValidationError,
	keysOf
} from "../helpers/http.helper";

const USERS_PATH = "/v1/admin/users";
const LOGIN_PATH = "/v1/auth/login";
const PROFILE_PATH = "/v1/users/me";
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const NOT_UUIDS = ["abc", "123", "00000000-0000-0000-0000", "null", "9.5"];
const PASSWORD_PATTERN = /^[0-9a-f]{8}$/;
const UUID_PATTERN =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const INITIAL_ADMIN_EMAIL = "admin@arqueo.local";
const CREATED_USER_KEYS = ["email", "id", "isAdmin", "name", "password"];
const USER_RESPONSE_KEYS = [
	"createdAt",
	"deletedAt",
	"email",
	"id",
	"isAdmin",
	"name",
	"updatedAt"
];
const WRONG_TYPE_VALUES: Record<string, unknown[]> = {
	name: [9, true, null, [], ["Ada"], {}, { a: 1 }, "", "   ", "a".repeat(81)],
	email: [
		9,
		true,
		null,
		[],
		["a@b.cl"],
		{},
		"",
		"   ",
		"sin-arroba",
		"a@",
		"@b.cl",
		"a b@c.cl"
	],
	isAdmin: ["true", "false", 0, 1, null, [], {}, "", "yes"]
};
const LITERAL_NAMES = [
	"Ada 🚀 Lovelace",
	"Привет",
	"日本語",
	"!!!",
	"'; DROP TABLE users; --",
	"<script>alert(1)</script>",
	"Robert'); DROP TABLE users;--",
	"a".repeat(80)
];

type Method = "get" | "post" | "patch" | "delete";

interface Endpoint {
	label: string;
	method: Method;
	path: (id: string) => string;
	body?: Record<string, unknown>;
	usesId: boolean;
}

const ENDPOINTS: Endpoint[] = [
	{
		label: "POST /admin/users",
		method: "post",
		path: () => USERS_PATH,
		body: { name: "Nuevo", email: "nuevo@arqueo.test", isAdmin: false },
		usesId: false
	},
	{
		label: "GET /admin/users",
		method: "get",
		path: () => USERS_PATH,
		usesId: false
	},
	{
		label: "GET /admin/users/:id",
		method: "get",
		path: id => `${USERS_PATH}/${id}`,
		usesId: true
	},
	{
		label: "PATCH /admin/users/:id",
		method: "patch",
		path: id => `${USERS_PATH}/${id}`,
		body: { name: "Renombrado" },
		usesId: true
	},
	{
		label: "POST /admin/users/:id/reset-password",
		method: "post",
		path: id => `${USERS_PATH}/${id}/reset-password`,
		usesId: true
	},
	{
		label: "PATCH /admin/users/:id/deactivate",
		method: "patch",
		path: id => `${USERS_PATH}/${id}/deactivate`,
		usesId: true
	},
	{
		label: "PATCH /admin/users/:id/reactivate",
		method: "patch",
		path: id => `${USERS_PATH}/${id}/reactivate`,
		usesId: true
	},
	{
		label: "DELETE /admin/users/:id",
		method: "delete",
		path: id => `${USERS_PATH}/${id}`,
		usesId: true
	}
];

interface CreatedUserBody {
	id: string;
	name: string;
	email: string;
	isAdmin: boolean;
	password: string;
}

interface UserBody {
	id: string;
	name: string;
	email: string;
	isAdmin: boolean;
	createdAt: string;
	updatedAt: string;
	deletedAt: string | null;
}

useTestApp();

function userPath(id: string): string {
	return `${USERS_PATH}/${id}`;
}

async function adminSession() {
	return await createUserWithSession({ isAdmin: true });
}

async function callEndpoint(
	endpoint: Endpoint,
	id: string,
	authorization?: string
) {
	const request = api()[endpoint.method](endpoint.path(id));
	if (authorization !== undefined)
		void request.set("Authorization", authorization);
	if (endpoint.body) void request.send(endpoint.body);

	return await request;
}

async function postUser(authorization: string, body: unknown) {
	return await api()
		.post(USERS_PATH)
		.set("Authorization", authorization)
		.send(body as object);
}

async function patchUser(authorization: string, id: string, body: unknown) {
	return await api()
		.patch(userPath(id))
		.set("Authorization", authorization)
		.send(body as object);
}

async function getUser(authorization: string, id: string) {
	return await api().get(userPath(id)).set("Authorization", authorization);
}

async function getUsers(authorization: string) {
	return await api().get(USERS_PATH).set("Authorization", authorization);
}

async function resetPassword(authorization: string, id: string) {
	return await api()
		.post(`${userPath(id)}/reset-password`)
		.set("Authorization", authorization);
}

async function resetPasswordBody(
	authorization: string,
	id: string
): Promise<{ password: string }> {
	const response = await resetPassword(authorization, id);

	return response.body as { password: string };
}

async function deactivate(authorization: string, id: string) {
	return await api()
		.patch(`${userPath(id)}/deactivate`)
		.set("Authorization", authorization);
}

async function reactivate(authorization: string, id: string) {
	return await api()
		.patch(`${userPath(id)}/reactivate`)
		.set("Authorization", authorization);
}

async function deleteUser(authorization: string, id: string) {
	return await api().delete(userPath(id)).set("Authorization", authorization);
}

async function login(email: string, password: string) {
	return await api().post(LOGIN_PATH).send({ email, password });
}

async function profileStatus(authorization: string): Promise<number> {
	const response = await api()
		.get(PROFILE_PATH)
		.set("Authorization", authorization);

	return response.status;
}

async function storedUser(id: string): Promise<User | null> {
	return await usersRepository().findOne({
		where: { id },
		withDeleted: true
	});
}

async function usersCount(): Promise<number> {
	return await usersRepository().count({ withDeleted: true });
}

async function activeAdminsCount(): Promise<number> {
	return await usersRepository().countBy({ isAdmin: true });
}

async function countOf(entity: new () => object): Promise<number> {
	return await testApp().get(DataSource).getRepository(entity).count();
}

async function createdBody(
	authorization: string,
	body: Record<string, unknown>
): Promise<CreatedUserBody> {
	const response = await postUser(authorization, body);
	expect(response.status).toBe(201);

	return response.body as CreatedUserBody;
}

function sortedStatuses(responses: Response[]): number[] {
	return responses.map(({ status }) => status).sort((a, b) => a - b);
}

function validBody(overrides: Record<string, unknown> = {}) {
	return {
		name: "Ada Lovelace",
		email: "ada@arqueo.test",
		isAdmin: false,
		...overrides
	};
}

describe("Admin users e2e", () => {
	describe.each(ENDPOINTS)("$label", endpoint => {
		it("responds 401 without a session", async () => {
			const target = await createUser();

			const response = await callEndpoint(endpoint, target.id);

			expectError(response, 401, "UNAUTHORIZED");
		});

		it.each([
			["a garbage token", "Bearer not-a-jwt"],
			["a non Bearer scheme", "Basic abc"],
			["an empty Bearer token", "Bearer "],
			["a bare token", "abc.def.ghi"]
		])("responds 401 with %s", async (_label, authorization) => {
			const target = await createUser();

			const response = await callEndpoint(
				endpoint,
				target.id,
				authorization
			);

			expectError(response, 401, "UNAUTHORIZED");
		});

		it("responds 401 with an expired token", async () => {
			const admin = await createUser({ isAdmin: true });
			const target = await createUser();
			const token = await signAccessToken(admin.id, { expiresIn: -10 });

			const response = await callEndpoint(
				endpoint,
				target.id,
				bearer(token)
			);

			expectError(response, 401, "UNAUTHORIZED");
		});

		it("responds 401 with a token signed with another secret", async () => {
			const admin = await createUser({ isAdmin: true });
			const target = await createUser();
			const token = await signAccessToken(admin.id, {
				secret: "another-secret"
			});

			const response = await callEndpoint(
				endpoint,
				target.id,
				bearer(token)
			);

			expectError(response, 401, "UNAUTHORIZED");
		});

		it("responds 401 with the token of a deleted admin", async () => {
			const { user, authorization } = await adminSession();
			await createUser({ isAdmin: true });
			const target = await createUser();
			await usersRepository().delete(user.id);

			const response = await callEndpoint(
				endpoint,
				target.id,
				authorization
			);

			expectError(response, 401, "UNAUTHORIZED");
		});

		it("responds 401 with the token of a deactivated admin", async () => {
			const { user, authorization } = await adminSession();
			await createUser({ isAdmin: true });
			const target = await createUser();
			await usersRepository().softDelete(user.id);

			const response = await callEndpoint(
				endpoint,
				target.id,
				authorization
			);

			expectError(response, 401, "UNAUTHORIZED");
		});

		it("responds 403 to a regular user without touching anything", async () => {
			const { authorization } = await createUserWithSession();
			const target = await createUser({ name: "Intacto" });
			const before = await usersCount();

			const response = await callEndpoint(
				endpoint,
				target.id,
				authorization
			);

			expectError(response, 403, "FORBIDDEN");
			expect(await usersCount()).toBe(before);
			const stored = await storedUser(target.id);
			expect(stored?.name).toBe("Intacto");
			expect(stored?.deletedAt).toBeNull();
			expect(stored?.password).toBe(target.password);
		});

		if (endpoint.usesId) {
			it.each(NOT_UUIDS)("responds 400 for the id %s", async id => {
				const { authorization } = await adminSession();

				const response = await callEndpoint(
					endpoint,
					id,
					authorization
				);

				expectError(response, 400, "BAD_REQUEST");
			});

			it("responds 404 for an unknown uuid", async () => {
				const { authorization } = await adminSession();

				const response = await callEndpoint(
					endpoint,
					UNKNOWN_ID,
					authorization
				);

				expectError(response, 404, "USER_NOT_FOUND");
			});
		}
	});

	describe("POST /admin/users", () => {
		it("creates a user and returns the exact body with the generated password", async () => {
			const { authorization } = await adminSession();

			const response = await postUser(authorization, validBody());

			expect(response.status).toBe(201);
			expect(keysOf(response.body)).toEqual(CREATED_USER_KEYS);
			const body = response.body as CreatedUserBody;
			expect(body).toEqual({
				id: expect.stringMatching(UUID_PATTERN) as string,
				name: "Ada Lovelace",
				email: "ada@arqueo.test",
				isAdmin: false,
				password: expect.stringMatching(PASSWORD_PATTERN) as string
			});
		});

		it("stores the password hashed and never in plain text", async () => {
			const { authorization } = await adminSession();

			const body = await createdBody(authorization, validBody());

			const stored = await storedUser(body.id);
			expect(stored?.password).not.toBe(body.password);
			expect(stored?.password).not.toContain(body.password);
			expect(stored?.password).toMatch(/^\$2[aby]\$\d{2}\$/);
			expect(stored).toMatchObject({
				name: "Ada Lovelace",
				email: "ada@arqueo.test",
				isAdmin: false,
				deletedAt: null
			});
		});

		it("returns a password that works for login", async () => {
			const { authorization } = await adminSession();
			const body = await createdBody(authorization, validBody());

			const response = await login(body.email, body.password);

			expect(response.status).toBe(200);
			expect(keysOf(response.body)).toEqual(["accessToken"]);
			const { accessToken } = response.body as { accessToken: string };
			expect(await profileStatus(bearer(accessToken))).toBe(200);
		});

		it("generates a different password for each user", async () => {
			const { authorization } = await adminSession();

			const passwords = new Set<string>();
			for (let index = 0; index < 5; index++) {
				const body = await createdBody(
					authorization,
					validBody({ email: `user${index}@arqueo.test` })
				);
				passwords.add(body.password);
			}

			expect(passwords.size).toBeGreaterThan(1);
		});

		it("trims and lowercases the email", async () => {
			const { authorization } = await adminSession();

			const body = await createdBody(
				authorization,
				validBody({ email: "  Ada@Arqueo.TEST \t" })
			);

			expect(body.email).toBe("ada@arqueo.test");
			expect((await storedUser(body.id))?.email).toBe("ada@arqueo.test");
			const response = await login("ADA@arqueo.test", body.password);
			expect(response.status).toBe(200);
		});

		it("creates an admin that can use the admin endpoints", async () => {
			const { authorization } = await adminSession();
			const body = await createdBody(
				authorization,
				validBody({ isAdmin: true })
			);
			expect(body.isAdmin).toBe(true);
			const loginResponse = await login(body.email, body.password);
			const { accessToken } = loginResponse.body as {
				accessToken: string;
			};

			const response = await getUsers(bearer(accessToken));

			expect(response.status).toBe(200);
		});

		it("creates a regular user that cannot use the admin endpoints", async () => {
			const { authorization } = await adminSession();
			const body = await createdBody(authorization, validBody());
			const loginResponse = await login(body.email, body.password);
			const { accessToken } = loginResponse.body as {
				accessToken: string;
			};

			const response = await getUsers(bearer(accessToken));

			expectError(response, 403, "FORBIDDEN");
		});

		it.each(["name", "email", "isAdmin"])(
			"responds 422 when %s is missing",
			async field => {
				const { authorization } = await adminSession();
				const body = Object.fromEntries(
					Object.entries(validBody()).filter(([key]) => key !== field)
				);
				const before = await usersCount();

				const response = await postUser(authorization, body);

				expectValidationError(response, [field]);
				expect(await usersCount()).toBe(before);
			}
		);

		it("responds 422 when the body is empty", async () => {
			const { authorization } = await adminSession();

			const response = await postUser(authorization, {});

			expectValidationError(response, ["name", "email", "isAdmin"]);
		});

		it.each(
			Object.entries(WRONG_TYPE_VALUES).flatMap(([field, values]) =>
				values.map(value => [field, value] as const)
			)
		)("responds 422 when %s is %j", async (field, value) => {
			const { authorization } = await adminSession();
			const before = await usersCount();

			const response = await postUser(
				authorization,
				validBody({ [field]: value })
			);

			expectValidationError(response, [field]);
			expect(await usersCount()).toBe(before);
		});

		it("responds 422 when a password is sent and creates nothing", async () => {
			const { authorization } = await adminSession();
			const before = await usersCount();

			const response = await postUser(
				authorization,
				validBody({ password: "elegida1" })
			);

			expectUnknownFields(response, ["password"]);
			expect(await usersCount()).toBe(before);
		});

		it.each([
			["id", UNKNOWN_ID],
			["deletedAt", null],
			["createdAt", "2020-01-01T00:00:00.000Z"],
			["unknown", "x"]
		])(
			"responds 422 when the extra field %s is sent",
			async (field, value) => {
				const { authorization } = await adminSession();

				const response = await postUser(
					authorization,
					validBody({ [field]: value })
				);

				expectError(response, 422, "VALIDATION_FAILED");
			}
		);

		it("trims the name before validating and storing it", async () => {
			const { authorization } = await adminSession();

			const body = await createdBody(
				authorization,
				validBody({ name: `  ${"a".repeat(80)} \t ` })
			);

			expect(body.name).toBe("a".repeat(80));
			expect((await storedUser(body.id))?.name).toBe("a".repeat(80));
		});

		it.each(LITERAL_NAMES)(
			"stores the name %j exactly as sent",
			async name => {
				const { authorization } = await adminSession();

				const body = await createdBody(
					authorization,
					validBody({ name })
				);

				expect(body.name).toBe(name);
				expect((await storedUser(body.id))?.name).toBe(name);
				expect(await usersRepository().count()).toBe(2);
			}
		);

		it("responds 400 when the body is not JSON", async () => {
			const { authorization } = await adminSession();

			const response = await api()
				.post(USERS_PATH)
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("{not json");

			expectError(response, 400, "BAD_REQUEST");
		});

		it("responds 422 when the body is missing", async () => {
			const { authorization } = await adminSession();

			const response = await api()
				.post(USERS_PATH)
				.set("Authorization", authorization);

			expectError(response, 422, "VALIDATION_FAILED");
		});

		it("responds 422 when the body is an array", async () => {
			const { authorization } = await adminSession();

			const response = await postUser(authorization, [validBody()]);

			expect([400, 422]).toContain(response.status);
			expect(await usersRepository().count()).toBe(1);
		});

		it("responds 409 for an email that already exists", async () => {
			const { authorization } = await adminSession();
			await createUser({ email: "ada@arqueo.test" });
			const before = await usersCount();

			const response = await postUser(authorization, validBody());

			expectError(response, 409, "EMAIL_ALREADY_IN_USE");
			expect(await usersCount()).toBe(before);
		});

		it("responds 409 for the same email with another capitalization", async () => {
			const { authorization } = await adminSession();
			await createUser({ email: "ada@arqueo.test" });

			const response = await postUser(
				authorization,
				validBody({ email: "ADA@Arqueo.TEST" })
			);

			expectError(response, 409, "EMAIL_ALREADY_IN_USE");
		});

		it("responds 409 for the same email with surrounding spaces", async () => {
			const { authorization } = await adminSession();
			await createUser({ email: "ada@arqueo.test" });

			const response = await postUser(
				authorization,
				validBody({ email: "  ada@arqueo.test  " })
			);

			expectError(response, 409, "EMAIL_ALREADY_IN_USE");
		});

		it("responds 409 for the email of a deactivated user", async () => {
			const { authorization } = await adminSession();
			await createUser({
				email: "ada@arqueo.test",
				deletedAt: new Date()
			});
			const before = await usersCount();

			const response = await postUser(authorization, validBody());

			expectError(response, 409, "EMAIL_ALREADY_IN_USE");
			expect(await usersCount()).toBe(before);
		});

		it("responds 409 when the same POST is sent twice in a row", async () => {
			const { authorization } = await adminSession();

			const first = await postUser(authorization, validBody());
			const second = await postUser(authorization, validBody());

			expect(first.status).toBe(201);
			expectError(second, 409, "EMAIL_ALREADY_IN_USE");
			expect(
				await usersRepository().countBy({ email: "ada@arqueo.test" })
			).toBe(1);
		});

		it("answers one 201 and one 409, never a 500, for two identical parallel POSTs", async () => {
			const { authorization } = await adminSession();

			const responses = await Promise.all([
				postUser(authorization, validBody()),
				postUser(authorization, validBody())
			]);

			expect(sortedStatuses(responses)).toEqual([201, 409]);
			expect(
				await usersRepository().countBy({ email: "ada@arqueo.test" })
			).toBe(1);
		});

		it("answers one 201 and one 409 for parallel POSTs with different capitalization", async () => {
			const { authorization } = await adminSession();

			const responses = await Promise.all([
				postUser(
					authorization,
					validBody({ email: "Ada@arqueo.test" })
				),
				postUser(
					authorization,
					validBody({ email: " ADA@arqueo.test" })
				)
			]);

			expect(sortedStatuses(responses)).toEqual([201, 409]);
			expect(
				await usersRepository().countBy({ email: "ada@arqueo.test" })
			).toBe(1);
		});

		it("never answers 500 for many parallel POSTs with the same email", async () => {
			const { authorization } = await adminSession();

			const responses = await Promise.all(
				Array.from({ length: 6 }, () =>
					postUser(authorization, validBody())
				)
			);

			const statuses = sortedStatuses(responses);
			expect(statuses.filter(status => status === 201)).toHaveLength(1);
			expect(statuses.filter(status => status === 409)).toHaveLength(5);
			expect(
				await usersRepository().countBy({ email: "ada@arqueo.test" })
			).toBe(1);
		});

		it("creates every user when parallel POSTs use different emails", async () => {
			const { authorization } = await adminSession();

			const responses = await Promise.all(
				Array.from({ length: 4 }, (_value, index) =>
					postUser(
						authorization,
						validBody({ email: `parallel${index}@arqueo.test` })
					)
				)
			);

			expect(sortedStatuses(responses)).toEqual([201, 201, 201, 201]);
			expect(await usersRepository().count()).toBe(5);
		});
	});

	describe("GET /admin/users", () => {
		it("lists active and deactivated users with the exact UserResponse shape", async () => {
			const { user, authorization } = await adminSession();
			const active = await createUser();
			const inactive = await createUser({ deletedAt: new Date() });

			const response = await getUsers(authorization);

			expect(response.status).toBe(200);
			const body = response.body as UserBody[];
			expect(body.map(({ id }) => id).sort()).toEqual(
				[user.id, active.id, inactive.id].sort()
			);
			for (const item of body)
				expect(keysOf(item)).toEqual(USER_RESPONSE_KEYS);
			const deactivatedItem = body.find(({ id }) => id === inactive.id);
			expect(deactivatedItem?.deletedAt).toEqual(expect.any(String));
			const activeItem = body.find(({ id }) => id === active.id);
			expect(activeItem).toEqual({
				id: active.id,
				name: active.name,
				email: active.email,
				isAdmin: false,
				createdAt: active.createdAt.toISOString(),
				updatedAt: active.updatedAt.toISOString(),
				deletedAt: null
			});
		});

		it("never exposes the password hash", async () => {
			const { authorization } = await adminSession();
			await createUser();

			const response = await getUsers(authorization);

			expect(JSON.stringify(response.body)).not.toContain("password");
			expect(JSON.stringify(response.body)).not.toContain("$2");
		});

		it("lists only the admin when nobody else exists", async () => {
			const { user, authorization } = await adminSession();

			const response = await getUsers(authorization);

			expect(response.status).toBe(200);
			expect((response.body as UserBody[]).map(({ id }) => id)).toEqual([
				user.id
			]);
		});

		it("rejects a body sent with the GET without breaking", async () => {
			const { authorization } = await adminSession();

			const response = await api()
				.get(USERS_PATH)
				.set("Authorization", authorization)
				.send({ anything: true });

			expect(response.status).toBe(200);
		});
	});

	describe("GET /admin/users/:id", () => {
		it("returns an active user with the exact UserResponse shape", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const response = await getUser(authorization, target.id);

			expect(response.status).toBe(200);
			expect(keysOf(response.body)).toEqual(USER_RESPONSE_KEYS);
			expect(response.body).toEqual({
				id: target.id,
				name: target.name,
				email: target.email,
				isAdmin: false,
				createdAt: target.createdAt.toISOString(),
				updatedAt: target.updatedAt.toISOString(),
				deletedAt: null
			});
		});

		it("returns a deactivated user with its deletedAt", async () => {
			const { authorization } = await adminSession();
			const target = await createUser({ deletedAt: new Date() });

			const response = await getUser(authorization, target.id);

			expect(response.status).toBe(200);
			expect(keysOf(response.body)).toEqual(USER_RESPONSE_KEYS);
			expect((response.body as UserBody).deletedAt).toEqual(
				expect.any(String)
			);
		});

		it("never exposes the password hash", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const response = await getUser(authorization, target.id);

			expect(JSON.stringify(response.body)).not.toContain("password");
		});

		it("responds 404 after the user is deleted", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();
			await usersRepository().delete(target.id);

			const response = await getUser(authorization, target.id);

			expectError(response, 404, "USER_NOT_FOUND");
		});
	});

	describe("PATCH /admin/users/:id", () => {
		it("edits name, email and isAdmin and returns the exact shape", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const response = await patchUser(authorization, target.id, {
				name: "Ada King",
				email: "ada.king@arqueo.test",
				isAdmin: true
			});

			expect(response.status).toBe(200);
			expect(keysOf(response.body)).toEqual(USER_RESPONSE_KEYS);
			expect(response.body).toMatchObject({
				id: target.id,
				name: "Ada King",
				email: "ada.king@arqueo.test",
				isAdmin: true,
				deletedAt: null
			});
			expect(await storedUser(target.id)).toMatchObject({
				name: "Ada King",
				email: "ada.king@arqueo.test",
				isAdmin: true
			});
		});

		it("keeps the password hash when editing", async () => {
			const { authorization } = await adminSession();
			const target = await createUserWithPassword();

			await patchUser(authorization, target.id, { name: "Otro" });

			expect((await storedUser(target.id))?.password).toBe(
				target.password
			);
			const response = await login(target.email, DEFAULT_PASSWORD);
			expect(response.status).toBe(200);
		});

		it.each([
			["name", { name: "Solo nombre" }],
			["email", { email: "solo.email@arqueo.test" }],
			["isAdmin", { isAdmin: true }]
		])("changes only %s", async (_field, patch) => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const response = await patchUser(authorization, target.id, patch);

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				id: target.id,
				name: target.name,
				email: target.email,
				isAdmin: false,
				...patch
			});
		});

		it("trims and lowercases the new email", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const response = await patchUser(authorization, target.id, {
				email: "  NUEVO@Arqueo.TEST "
			});

			expect(response.status).toBe(200);
			expect((response.body as UserBody).email).toBe("nuevo@arqueo.test");
		});

		it("returns the user unchanged for an empty body", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const response = await patchUser(authorization, target.id, {});

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				id: target.id,
				name: target.name,
				email: target.email,
				isAdmin: false
			});
			expect(await storedUser(target.id)).toMatchObject({
				name: target.name,
				email: target.email
			});
		});

		it("accepts the email the user already has, even with other capitalization", async () => {
			const { authorization } = await adminSession();
			const target = await createUser({ email: "same@arqueo.test" });

			const response = await patchUser(authorization, target.id, {
				email: "SAME@arqueo.test"
			});

			expect(response.status).toBe(200);
			expect((response.body as UserBody).email).toBe("same@arqueo.test");
		});

		it.each(
			Object.entries(WRONG_TYPE_VALUES).flatMap(([field, values]) =>
				values.map(value => [field, value] as const)
			)
		)("responds 422 when %s is %j", async (field, value) => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const response = await patchUser(authorization, target.id, {
				[field]: value
			});

			expectValidationError(response, [field]);
			expect(await storedUser(target.id)).toMatchObject({
				name: target.name,
				email: target.email,
				isAdmin: false
			});
		});

		it("responds 422 when a password is sent", async () => {
			const { authorization } = await adminSession();
			const target = await createUserWithPassword();

			const response = await patchUser(authorization, target.id, {
				password: "elegida1"
			});

			expectError(response, 422, "VALIDATION_FAILED");
			expect((await storedUser(target.id))?.password).toBe(
				target.password
			);
		});

		it.each([
			["id", UNKNOWN_ID],
			["deletedAt", null],
			["unknown", "x"]
		])(
			"responds 422 when the extra field %s is sent",
			async (field, value) => {
				const { authorization } = await adminSession();
				const target = await createUser();

				const response = await patchUser(authorization, target.id, {
					[field]: value
				});

				expectError(response, 422, "VALIDATION_FAILED");
			}
		);

		it.each(LITERAL_NAMES)(
			"stores the name %j exactly as sent",
			async name => {
				const { authorization } = await adminSession();
				const target = await createUser();

				const response = await patchUser(authorization, target.id, {
					name
				});

				expect(response.status).toBe(200);
				expect((await storedUser(target.id))?.name).toBe(name);
				expect(await usersRepository().count()).toBe(2);
			}
		);

		it("responds 400 when the body is not JSON", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const response = await api()
				.patch(userPath(target.id))
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("{not json");

			expectError(response, 400, "BAD_REQUEST");
		});

		it("responds 409 when another user already has the email", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();
			const other = await createUser({ email: "taken@arqueo.test" });

			const response = await patchUser(authorization, target.id, {
				email: "TAKEN@arqueo.test"
			});

			expectError(response, 409, "EMAIL_ALREADY_IN_USE");
			expect((await storedUser(target.id))?.email).toBe(target.email);
			expect((await storedUser(other.id))?.email).toBe(
				"taken@arqueo.test"
			);
		});

		it("responds 409 when a deactivated user has the email", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();
			await createUser({
				email: "ghost@arqueo.test",
				deletedAt: new Date()
			});

			const response = await patchUser(authorization, target.id, {
				email: "ghost@arqueo.test"
			});

			expectError(response, 409, "EMAIL_ALREADY_IN_USE");
		});

		it("answers one 200 and one 409 for two users racing for the same email", async () => {
			const { authorization } = await adminSession();
			const first = await createUser();
			const second = await createUser();

			const responses = await Promise.all([
				patchUser(authorization, first.id, {
					email: "race@arqueo.test"
				}),
				patchUser(authorization, second.id, {
					email: "race@arqueo.test"
				})
			]);

			expect(sortedStatuses(responses)).toEqual([200, 409]);
			expect(
				await usersRepository().countBy({ email: "race@arqueo.test" })
			).toBe(1);
		});

		it("responds 409 when removing isAdmin from the last active admin", async () => {
			const { user, authorization } = await adminSession();

			const response = await patchUser(authorization, user.id, {
				isAdmin: false
			});

			expectError(response, 409, "LAST_ADMIN");
			expect((await storedUser(user.id))?.isAdmin).toBe(true);
		});

		it("lets an admin remove isAdmin from another admin while one remains", async () => {
			const { user, authorization } = await adminSession();
			const other = await createUser({ isAdmin: true });

			const response = await patchUser(authorization, other.id, {
				isAdmin: false
			});

			expect(response.status).toBe(200);
			expect((response.body as UserBody).isAdmin).toBe(false);
			expect(await activeAdminsCount()).toBe(1);
			expect((await storedUser(user.id))?.isAdmin).toBe(true);
		});

		it("does not count a deactivated admin as the remaining admin", async () => {
			const { user, authorization } = await adminSession();
			await createUser({ isAdmin: true, deletedAt: new Date() });

			const response = await patchUser(authorization, user.id, {
				isAdmin: false
			});

			expectError(response, 409, "LAST_ADMIN");
		});

		it("takes admin access away from the next request when the user loses isAdmin", async () => {
			const { user, authorization } = await adminSession();
			const other = await adminSession();

			const response = await patchUser(authorization, user.id, {
				isAdmin: false
			});

			expect(response.status).toBe(200);
			expectError(await getUsers(authorization), 403, "FORBIDDEN");
			expect((await getUsers(other.authorization)).status).toBe(200);
		});

		it("never leaves zero admins when two admins demote each other in parallel", async () => {
			const first = await adminSession();
			const second = await adminSession();

			const responses = await Promise.all([
				patchUser(first.authorization, second.user.id, {
					isAdmin: false
				}),
				patchUser(second.authorization, first.user.id, {
					isAdmin: false
				})
			]);

			const statuses = sortedStatuses(responses);
			expect(statuses.every(status => status < 500)).toBe(true);
			expect(statuses.filter(status => status === 200)).toHaveLength(1);
			expect(await activeAdminsCount()).toBe(1);
		});

		it("responds 404 for a deactivated user", async () => {
			const { authorization } = await adminSession();
			const target = await createUser({ deletedAt: new Date() });

			const response = await patchUser(authorization, target.id, {
				name: "Nuevo"
			});

			expectError(response, 404, "USER_NOT_FOUND");
			expect((await storedUser(target.id))?.name).toBe(target.name);
		});

		it("responds 404 for a deleted user", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();
			await usersRepository().delete(target.id);

			const response = await patchUser(authorization, target.id, {
				name: "Nuevo"
			});

			expectError(response, 404, "USER_NOT_FOUND");
		});
	});

	describe("POST /admin/users/:id/reset-password", () => {
		it("returns a new password with 200 and only the password key", async () => {
			const { authorization } = await adminSession();
			const target = await createUserWithPassword();

			const response = await resetPassword(authorization, target.id);

			expect(response.status).toBe(200);
			expect(keysOf(response.body)).toEqual(["password"]);
			expect((response.body as { password: string }).password).toMatch(
				PASSWORD_PATTERN
			);
		});

		it("lets the user log in with the new password and not with the old one", async () => {
			const { authorization } = await adminSession();
			const target = await createUserWithPassword();
			const { password } = await resetPasswordBody(
				authorization,
				target.id
			);

			const withNew = await login(target.email, password);
			const withOld = await login(target.email, DEFAULT_PASSWORD);

			expect(withNew.status).toBe(200);
			expectError(withOld, 401, "INVALID_CREDENTIALS");
		});

		it("stores the new password hashed", async () => {
			const { authorization } = await adminSession();
			const target = await createUserWithPassword();
			const { password } = await resetPasswordBody(
				authorization,
				target.id
			);

			const stored = await storedUser(target.id);

			expect(stored?.password).not.toBe(target.password);
			expect(stored?.password).not.toContain(password);
			expect(stored?.password).toMatch(/^\$2[aby]\$\d{2}\$/);
		});

		it("returns a different password each time", async () => {
			const { authorization } = await adminSession();
			const target = await createUserWithPassword();

			const first = await resetPassword(authorization, target.id);
			const second = await resetPassword(authorization, target.id);

			expect(first.status).toBe(200);
			expect(second.status).toBe(200);
			const secondPassword = (second.body as { password: string })
				.password;
			expect(
				await login(target.email, secondPassword).then(
					({ status }) => status
				)
			).toBe(200);
			expectError(
				await login(
					target.email,
					(first.body as { password: string }).password
				),
				401,
				"INVALID_CREDENTIALS"
			);
		});

		it("keeps the user's session token valid after a reset", async () => {
			const { authorization } = await adminSession();
			const target = await createUserWithPassword();
			const session = bearer(await signAccessToken(target.id));

			await resetPassword(authorization, target.id);

			expect(await profileStatus(session)).toBe(200);
		});

		it("does not change other users' passwords", async () => {
			const { authorization } = await adminSession();
			const target = await createUserWithPassword();
			const bystander = await createUserWithPassword();

			await resetPassword(authorization, target.id);

			expect((await storedUser(bystander.id))?.password).toBe(
				bystander.password
			);
			expect(
				(await login(bystander.email, DEFAULT_PASSWORD)).status
			).toBe(200);
		});

		it("responds 404 for a deactivated user and keeps its password", async () => {
			const { authorization } = await adminSession();
			const target = await createUserWithPassword(DEFAULT_PASSWORD, {
				deletedAt: new Date()
			});

			const response = await resetPassword(authorization, target.id);

			expectError(response, 404, "USER_NOT_FOUND");
			expect((await storedUser(target.id))?.password).toBe(
				target.password
			);
		});

		it("resets a user reactivated afterwards", async () => {
			const { authorization } = await adminSession();
			const target = await createUserWithPassword(DEFAULT_PASSWORD, {
				deletedAt: new Date()
			});
			await reactivate(authorization, target.id);

			const response = await resetPassword(authorization, target.id);

			expect(response.status).toBe(200);
		});

		it("lets an admin reset their own password", async () => {
			const admin = await createUserWithPassword(DEFAULT_PASSWORD, {
				isAdmin: true
			});
			const authorization = bearer(await signAccessToken(admin.id));

			const response = await resetPassword(authorization, admin.id);

			expect(response.status).toBe(200);
			const { password } = response.body as { password: string };
			expect((await login(admin.email, password)).status).toBe(200);
			expectError(
				await login(admin.email, DEFAULT_PASSWORD),
				401,
				"INVALID_CREDENTIALS"
			);
		});

		it("never answers 500 for parallel resets and leaves a working password", async () => {
			const { authorization } = await adminSession();
			const target = await createUserWithPassword();

			const responses = await Promise.all([
				resetPassword(authorization, target.id),
				resetPassword(authorization, target.id),
				resetPassword(authorization, target.id)
			]);

			expect(sortedStatuses(responses)).toEqual([200, 200, 200]);
			const passwords = responses.map(
				({ body }) => (body as { password: string }).password
			);
			const statuses = await Promise.all(
				passwords.map(
					async password =>
						(await login(target.email, password)).status
				)
			);
			expect(statuses.filter(status => status === 200)).toHaveLength(1);
		});
	});

	describe("PATCH /admin/users/:id/deactivate", () => {
		it("responds 204 without a body and marks deletedAt", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const response = await deactivate(authorization, target.id);

			expect(response.status).toBe(204);
			expect(response.body).toEqual({});
			expect(response.text).toBe("");
			expect((await storedUser(target.id))?.deletedAt).toBeInstanceOf(
				Date
			);
		});

		it("keeps the user's data and email", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();
			const period = await createPeriod(target.id, 2026, 9);

			await deactivate(authorization, target.id);

			expect(await storedUser(target.id)).toMatchObject({
				name: target.name,
				email: target.email,
				password: target.password
			});
			expect(await periodsOf(target.id)).toHaveLength(1);
			expect((await periodsOf(target.id))[0].id).toBe(period.id);
		});

		it("is idempotent and keeps the first deletedAt", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();
			await deactivate(authorization, target.id);
			const firstDeletedAt = (await storedUser(target.id))?.deletedAt;

			const response = await deactivate(authorization, target.id);

			expect(response.status).toBe(204);
			expect((await storedUser(target.id))?.deletedAt).toEqual(
				firstDeletedAt
			);
		});

		it("is idempotent for parallel requests", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const responses = await Promise.all([
				deactivate(authorization, target.id),
				deactivate(authorization, target.id),
				deactivate(authorization, target.id)
			]);

			expect(sortedStatuses(responses)).toEqual([204, 204, 204]);
			expect((await storedUser(target.id))?.deletedAt).toBeInstanceOf(
				Date
			);
		});

		it("makes the token of the deactivated user stop working", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();
			const session = bearer(await signAccessToken(target.id));
			expect(await profileStatus(session)).toBe(200);

			await deactivate(authorization, target.id);

			expect(await profileStatus(session)).toBe(401);
		});

		it("makes login fail for the deactivated user", async () => {
			const { authorization } = await adminSession();
			const target = await createUserWithPassword();

			await deactivate(authorization, target.id);

			expectError(
				await login(target.email, DEFAULT_PASSWORD),
				401,
				"INVALID_CREDENTIALS"
			);
		});

		it("lets an admin deactivate themselves while another admin remains", async () => {
			const { user, authorization } = await adminSession();
			await createUser({ isAdmin: true });

			const response = await deactivate(authorization, user.id);

			expect(response.status).toBe(204);
			expectError(await getUsers(authorization), 401, "UNAUTHORIZED");
		});

		it("responds 409 for the last active admin", async () => {
			const { user, authorization } = await adminSession();
			await createUser();

			const response = await deactivate(authorization, user.id);

			expectError(response, 409, "LAST_ADMIN");
			expect((await storedUser(user.id))?.deletedAt).toBeNull();
			expect((await getUsers(authorization)).status).toBe(200);
		});

		it("responds 409 for the last active admin even when a deactivated admin exists", async () => {
			const { user, authorization } = await adminSession();
			await createUser({ isAdmin: true, deletedAt: new Date() });

			const response = await deactivate(authorization, user.id);

			expectError(response, 409, "LAST_ADMIN");
		});

		it("responds 204 when deactivating an already deactivated admin", async () => {
			const { authorization } = await adminSession();
			const ghost = await createUser({
				isAdmin: true,
				deletedAt: new Date()
			});

			const response = await deactivate(authorization, ghost.id);

			expect(response.status).toBe(204);
		});

		it("never leaves zero active admins when two admins deactivate each other in parallel", async () => {
			const first = await adminSession();
			const second = await adminSession();

			const responses = await Promise.all([
				deactivate(first.authorization, second.user.id),
				deactivate(second.authorization, first.user.id)
			]);

			const statuses = sortedStatuses(responses);
			expect(statuses.every(status => status < 500)).toBe(true);
			expect(statuses.filter(status => status === 204)).toHaveLength(1);
			expect(await activeAdminsCount()).toBe(1);
		});
	});

	describe("PATCH /admin/users/:id/reactivate", () => {
		it("responds 204 and clears deletedAt", async () => {
			const { authorization } = await adminSession();
			const target = await createUser({ deletedAt: new Date() });

			const response = await reactivate(authorization, target.id);

			expect(response.status).toBe(204);
			expect(response.text).toBe("");
			expect((await storedUser(target.id))?.deletedAt).toBeNull();
		});

		it("is idempotent for an active user", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const first = await reactivate(authorization, target.id);
			const second = await reactivate(authorization, target.id);

			expect(first.status).toBe(204);
			expect(second.status).toBe(204);
			expect((await storedUser(target.id))?.deletedAt).toBeNull();
		});

		it("is idempotent for parallel requests", async () => {
			const { authorization } = await adminSession();
			const target = await createUser({ deletedAt: new Date() });

			const responses = await Promise.all([
				reactivate(authorization, target.id),
				reactivate(authorization, target.id),
				reactivate(authorization, target.id)
			]);

			expect(sortedStatuses(responses)).toEqual([204, 204, 204]);
			expect((await storedUser(target.id))?.deletedAt).toBeNull();
		});

		it("makes the old token of the user work again", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();
			const session = bearer(await signAccessToken(target.id));
			await deactivate(authorization, target.id);
			expect(await profileStatus(session)).toBe(401);

			await reactivate(authorization, target.id);

			expect(await profileStatus(session)).toBe(200);
		});

		it("makes login work again with the original password", async () => {
			const { authorization } = await adminSession();
			const target = await createUserWithPassword();
			await deactivate(authorization, target.id);

			await reactivate(authorization, target.id);

			expect((await login(target.email, DEFAULT_PASSWORD)).status).toBe(
				200
			);
		});

		it("restores the admin role of a reactivated admin", async () => {
			const { authorization } = await adminSession();
			const other = await adminSession();
			await deactivate(authorization, other.user.id);
			expectError(
				await getUsers(other.authorization),
				401,
				"UNAUTHORIZED"
			);

			await reactivate(authorization, other.user.id);

			expect((await getUsers(other.authorization)).status).toBe(200);
			expect(await activeAdminsCount()).toBe(2);
		});

		it("keeps the email reserved while deactivated and after reactivating", async () => {
			const { authorization } = await adminSession();
			const target = await createUser({ email: "back@arqueo.test" });
			await deactivate(authorization, target.id);
			expectError(
				await postUser(
					authorization,
					validBody({ email: "back@arqueo.test" })
				),
				409,
				"EMAIL_ALREADY_IN_USE"
			);

			await reactivate(authorization, target.id);

			expectError(
				await postUser(
					authorization,
					validBody({ email: "back@arqueo.test" })
				),
				409,
				"EMAIL_ALREADY_IN_USE"
			);
			expect((await storedUser(target.id))?.deletedAt).toBeNull();
		});
	});

	describe("DELETE /admin/users/:id", () => {
		it("responds 204 without a body and removes the row", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const response = await deleteUser(authorization, target.id);

			expect(response.status).toBe(204);
			expect(response.text).toBe("");
			expect(await storedUser(target.id)).toBeNull();
		});

		it("deletes a deactivated user", async () => {
			const { authorization } = await adminSession();
			const target = await createUser({ deletedAt: new Date() });

			const response = await deleteUser(authorization, target.id);

			expect(response.status).toBe(204);
			expect(await storedUser(target.id)).toBeNull();
		});

		it("cascades to the months, sections and rows of the user", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();
			const period = await createPeriod(target.id, 2026, 9);
			const otherPeriod = await createPeriod(target.id, 2026, 10);
			const section = await createSection(period.id);
			await createSection(otherPeriod.id);
			await createTransaction(section.id);
			await createTransaction(section.id, { description: "Luz" });

			const response = await deleteUser(authorization, target.id);

			expect(response.status).toBe(204);
			expect(await periodsOf(target.id)).toHaveLength(0);
			expect(await sectionsOf(period.id)).toHaveLength(0);
			expect(await countOf(Period)).toBe(0);
			expect(await countOf(Section)).toBe(0);
			expect(await countOf(Transaction)).toBe(0);
		});

		it("does not touch the data of other users", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();
			const bystander = await createUser();
			const targetPeriod = await createPeriod(target.id, 2026, 9);
			const bystanderPeriod = await createPeriod(bystander.id, 2026, 9);
			await createTransaction((await createSection(targetPeriod.id)).id);
			const bystanderSection = await createSection(bystanderPeriod.id);
			await createTransaction(bystanderSection.id);

			await deleteUser(authorization, target.id);

			expect(await periodsOf(bystander.id)).toHaveLength(1);
			expect(await sectionsOf(bystanderPeriod.id)).toHaveLength(1);
			expect(await countOf(Transaction)).toBe(1);
			expect(await storedUser(bystander.id)).not.toBeNull();
		});

		it("makes the token of the deleted user stop working", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();
			const session = bearer(await signAccessToken(target.id));

			await deleteUser(authorization, target.id);

			expect(await profileStatus(session)).toBe(401);
		});

		it("lets the email be used again after deleting", async () => {
			const { authorization } = await adminSession();
			const target = await createUser({ email: "again@arqueo.test" });
			await deleteUser(authorization, target.id);

			const response = await postUser(
				authorization,
				validBody({ email: "again@arqueo.test" })
			);

			expect(response.status).toBe(201);
		});

		it("responds 404 the second time", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();
			await deleteUser(authorization, target.id);

			const response = await deleteUser(authorization, target.id);

			expectError(response, 404, "USER_NOT_FOUND");
		});

		it("answers one 204 and one 404, never a 500, for parallel deletes of the same user", async () => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const responses = await Promise.all([
				deleteUser(authorization, target.id),
				deleteUser(authorization, target.id)
			]);

			expect(sortedStatuses(responses)).toEqual([204, 404]);
			expect(await storedUser(target.id)).toBeNull();
		});

		it("responds 409 for the last active admin and keeps it", async () => {
			const { user, authorization } = await adminSession();
			await createUser();

			const response = await deleteUser(authorization, user.id);

			expectError(response, 409, "LAST_ADMIN");
			expect(await storedUser(user.id)).not.toBeNull();
			expect((await getUsers(authorization)).status).toBe(200);
		});

		it("responds 409 for the last active admin even when a deactivated admin exists", async () => {
			const { user, authorization } = await adminSession();
			await createUser({ isAdmin: true, deletedAt: new Date() });

			const response = await deleteUser(authorization, user.id);

			expectError(response, 409, "LAST_ADMIN");
		});

		it("deletes a deactivated admin while one active admin remains", async () => {
			const { authorization } = await adminSession();
			const ghost = await createUser({
				isAdmin: true,
				deletedAt: new Date()
			});

			const response = await deleteUser(authorization, ghost.id);

			expect(response.status).toBe(204);
			expect(await activeAdminsCount()).toBe(1);
		});

		it("lets an admin delete themselves while another admin remains", async () => {
			const { user, authorization } = await adminSession();
			await createUser({ isAdmin: true });

			const response = await deleteUser(authorization, user.id);

			expect(response.status).toBe(204);
			expect(await storedUser(user.id)).toBeNull();
			expectError(await getUsers(authorization), 401, "UNAUTHORIZED");
		});

		it("never leaves zero active admins when two admins delete each other in parallel", async () => {
			const first = await adminSession();
			const second = await adminSession();

			const responses = await Promise.all([
				deleteUser(first.authorization, second.user.id),
				deleteUser(second.authorization, first.user.id)
			]);

			const statuses = sortedStatuses(responses);
			expect(statuses.every(status => status < 500)).toBe(true);
			expect(statuses.filter(status => status === 204)).toHaveLength(1);
			expect(await activeAdminsCount()).toBe(1);
		});

		it("never leaves zero active admins when one admin deletes while the other deactivates", async () => {
			const first = await adminSession();
			const second = await adminSession();

			const responses = await Promise.all([
				deleteUser(first.authorization, second.user.id),
				deactivate(second.authorization, first.user.id)
			]);

			expect(
				sortedStatuses(responses).every(status => status < 500)
			).toBe(true);
			expect(await activeAdminsCount()).toBeGreaterThanOrEqual(1);
		});

		it("keeps at least one admin when three admins remove each other in parallel", async () => {
			const admins = [
				await adminSession(),
				await adminSession(),
				await adminSession()
			];

			const responses = await Promise.all(
				admins.map(({ authorization }, index) =>
					deleteUser(
						authorization,
						admins[(index + 1) % admins.length].user.id
					)
				)
			);

			expect(
				sortedStatuses(responses).every(status => status < 500)
			).toBe(true);
			expect(await activeAdminsCount()).toBeGreaterThanOrEqual(1);
		});
	});

	describe("Initial admin", () => {
		let warn: jest.SpyInstance;
		let error: jest.SpyInstance;

		beforeEach(() => {
			warn = jest.spyOn(Logger.prototype, "warn").mockImplementation();
			error = jest.spyOn(Logger.prototype, "error").mockImplementation();
		});

		afterEach(() => jest.restoreAllMocks());

		async function ensureAdminExists(): Promise<void> {
			await testApp().get(InitialAdminService).ensureAdminExists();
		}

		function loggedPassword(): string {
			const [message] = warn.mock.calls.at(-1) as [string];
			const [, password] =
				/with password (\S+)\. Change it/.exec(message) ?? [];

			return password;
		}

		it("creates admin@arqueo.local when there are no users", async () => {
			await ensureAdminExists();

			const admins = await usersRepository().find({
				withDeleted: true
			});
			expect(admins).toHaveLength(1);
			expect(admins[0]).toMatchObject({
				email: INITIAL_ADMIN_EMAIL,
				name: InitialAdminService.NAME,
				isAdmin: true,
				deletedAt: null
			});
		});

		it("creates an admin whose logged password works for login", async () => {
			await ensureAdminExists();

			const password = loggedPassword();
			const response = await login(INITIAL_ADMIN_EMAIL, password);

			expect(password).toMatch(PASSWORD_PATTERN);
			expect(response.status).toBe(200);
			const { accessToken } = response.body as { accessToken: string };
			expect((await getUsers(bearer(accessToken))).status).toBe(200);
		});

		it("stores the initial admin password hashed", async () => {
			await ensureAdminExists();

			const password = loggedPassword();
			const [admin] = await usersRepository().find();

			expect(admin.password).not.toContain(password);
			expect(admin.password).toMatch(/^\$2[aby]\$\d{2}\$/);
		});

		it("does nothing when an active admin already exists", async () => {
			const existing = await createUser({ isAdmin: true });

			await ensureAdminExists();

			const users = await usersRepository().find({ withDeleted: true });
			expect(users.map(({ id }) => id)).toEqual([existing.id]);
			expect(warn).not.toHaveBeenCalled();
			expect(error).not.toHaveBeenCalled();
		});

		it("does nothing when only regular users exist and one is an active admin", async () => {
			await createUser();
			await createUser({ isAdmin: true });

			await ensureAdminExists();

			expect(await usersCount()).toBe(2);
		});

		it("does not count a deactivated admin as an active admin", async () => {
			await createUser({ isAdmin: true, deletedAt: new Date() });

			await ensureAdminExists();

			const created = await usersRepository().findOneBy({
				email: INITIAL_ADMIN_EMAIL
			});
			expect(created).toMatchObject({ isAdmin: true, deletedAt: null });
			expect(await usersCount()).toBe(2);
			expect(await activeAdminsCount()).toBe(1);
		});

		it("is idempotent when run twice", async () => {
			await ensureAdminExists();
			await ensureAdminExists();

			expect(await usersCount()).toBe(1);
		});

		it("does not throw nor create anything when a regular user has the email", async () => {
			const squatter = await createUser({
				email: INITIAL_ADMIN_EMAIL,
				isAdmin: false
			});

			await expect(ensureAdminExists()).resolves.toBeUndefined();

			const users = await usersRepository().find({ withDeleted: true });
			expect(users.map(({ id }) => id)).toEqual([squatter.id]);
			expect(users[0].isAdmin).toBe(false);
			expect(await activeAdminsCount()).toBe(0);
		});

		it("does not throw nor create anything when a deactivated user has the email", async () => {
			const squatter = await createUser({
				email: INITIAL_ADMIN_EMAIL,
				isAdmin: false,
				deletedAt: new Date()
			});

			await expect(ensureAdminExists()).resolves.toBeUndefined();

			const users = await usersRepository().find({ withDeleted: true });
			expect(users.map(({ id }) => id)).toEqual([squatter.id]);
		});

		it("does not throw nor create anything when a deactivated admin has the email", async () => {
			await createUser({
				email: INITIAL_ADMIN_EMAIL,
				isAdmin: true,
				deletedAt: new Date()
			});

			await expect(ensureAdminExists()).resolves.toBeUndefined();

			expect(await usersCount()).toBe(1);
			expect(await activeAdminsCount()).toBe(0);
		});
	});
});
