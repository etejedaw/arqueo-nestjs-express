import { Logger } from "@nestjs/common";
import { compareSync } from "bcrypt";
import type { Response } from "supertest";
import { DataSource, DeepPartial } from "typeorm";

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
const UNKNOWN_IDS_OF_OTHER_VERSIONS = [
	["version 1", "a8098c1a-f86e-11da-bd1a-00112444be1e"],
	["nil", "00000000-0000-0000-0000-000000000000"]
];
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
const INVALID_VALUES: Record<string, unknown[]> = {
	name: [9, "", "   ", "a".repeat(81)],
	email: [9, "", "   ", "sin-arroba", "a@", "@b.cl", "a b@c.cl"],
	isAdmin: ["true", 1]
};
const WRONG_SHAPE_VALUES: Record<string, unknown[]> = {
	name: [true, null, [], ["Ada"], {}, { a: 1 }, 1e308, -1, 0.5],
	email: [true, null, [], ["a@b.cl"], {}, { email: "a@b.cl" }, -1],
	isAdmin: ["false", 0, null, [], [true], {}, "", "yes", "sí", 1e308, -1, 0.5]
};
const LITERAL_NAMES = [
	"Ada 🚀 Lovelace",
	"Привет",
	"日本語",
	"!!!",
	"'; DROP TABLE users; --",
	"<script>alert(1)</script>",
	"Robert'); DROP TABLE users;--",
	"a".repeat(80),
	"José Ñúñez Ávila",
	"O'Higgins",
	"100%_real",
	"María  José",
	"Ada\nLovelace",
	"12345",
	"<b>Ada</b> &amp; Grace",
	"ñ".repeat(80),
	"😀".repeat(80)
];
const NAMES_ONE_OVER_THE_LIMIT = [
	"ñ".repeat(81),
	"😀".repeat(81),
	"á".repeat(40) + "b".repeat(41)
];
const BLANK_NAMES = ["\n", "\t\n  \r\n", " \u00a0 "];
const INVALID_EMAILS = [
	"<script>@arqueo.test",
	"ada\n@arqueo.test",
	"ada\u0000@arqueo.test",
	"ada@arqueo.test, otra@arqueo.test",
	"ada@@arqueo.test",
	"ada@arqueo",
	"🚀@arqueo.test"
];
const NON_OBJECT_JSON_BODIES = ["null", '"Ada"', "42", "true"];
const LOOKALIKE_IDS = [
	`%7B${UNKNOWN_ID}%7D`,
	UNKNOWN_ID.replaceAll("-", ""),
	`%20${UNKNOWN_ID}`,
	`${UNKNOWN_ID}%20`,
	`${UNKNOWN_ID}0`,
	encodeURIComponent("1' OR '1'='1"),
	encodeURIComponent(`${UNKNOWN_ID}/reset-password`)
];
const PROTOTYPE_KEYS = ["__proto__", "constructor"];
const OVERSIZED_NAME = "a".repeat(200_000);
const REPLACED_HASH = "$2b$04$replaced-by-another-admin";
const ISSUED_BEFORE_THE_CHANGE_MS = 60_000;

type Method = "get" | "post" | "patch" | "delete";

interface Endpoint {
	method: Method;
	path: (id: string) => string;
	body?: Record<string, unknown>;
	usesId: boolean;
	successStatus: number;
	targetOverrides?: DeepPartial<User>;
	expectApplied?: (target: User) => Promise<void>;
}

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

const CREATE_ENDPOINT: Endpoint = {
	method: "post",
	path: () => USERS_PATH,
	body: { name: "Nuevo", email: "nuevo@arqueo.test", isAdmin: false },
	usesId: false,
	successStatus: 201,
	expectApplied: async () => {
		expect(
			await usersRepository().countBy({ email: "nuevo@arqueo.test" })
		).toBe(1);
	}
};

const LIST_ENDPOINT: Endpoint = {
	method: "get",
	path: () => USERS_PATH,
	usesId: false,
	successStatus: 200
};

const GET_ENDPOINT: Endpoint = {
	method: "get",
	path: id => userPath(id),
	usesId: true,
	successStatus: 200
};

const UPDATE_ENDPOINT: Endpoint = {
	method: "patch",
	path: id => userPath(id),
	body: { name: "Renombrado" },
	usesId: true,
	successStatus: 200,
	expectApplied: async target => {
		expect((await storedUser(target.id))?.name).toBe("Renombrado");
	}
};

const RESET_ENDPOINT: Endpoint = {
	method: "post",
	path: id => `${userPath(id)}/reset-password`,
	usesId: true,
	successStatus: 200,
	expectApplied: async target => {
		expect((await storedUser(target.id))?.password).not.toBe(
			target.password
		);
	}
};

const DEACTIVATE_ENDPOINT: Endpoint = {
	method: "patch",
	path: id => `${userPath(id)}/deactivate`,
	usesId: true,
	successStatus: 204,
	expectApplied: async target => {
		expect((await storedUser(target.id))?.deletedAt).toBeInstanceOf(Date);
	}
};

const REACTIVATE_ENDPOINT: Endpoint = {
	method: "patch",
	path: id => `${userPath(id)}/reactivate`,
	usesId: true,
	successStatus: 204,
	targetOverrides: { deletedAt: new Date() },
	expectApplied: async target => {
		expect((await storedUser(target.id))?.deletedAt).toBeNull();
	}
};

const DELETE_ENDPOINT: Endpoint = {
	method: "delete",
	path: id => userPath(id),
	usesId: true,
	successStatus: 204,
	expectApplied: async target => {
		expect(await storedUser(target.id)).toBeNull();
	}
};

useTestApp();

describe("POST /v1/admin/users", () => {
	itChecksSessionAndPermissions(CREATE_ENDPOINT);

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

	it.each(fieldValuePairs(INVALID_VALUES))(
		"responds 422 when %s is %j",
		async (field, value) => {
			const { authorization } = await adminSession();
			const before = await usersCount();

			const response = await postUser(
				authorization,
				validBody({ [field]: value })
			);

			expectValidationError(response, [field]);
			expect(await usersCount()).toBe(before);
		}
	);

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
	])("responds 422 when the extra field %s is sent", async (field, value) => {
		const { authorization } = await adminSession();

		const response = await postUser(
			authorization,
			validBody({ [field]: value })
		);

		expectError(response, 422, "VALIDATION_FAILED");
	});

	it("trims the name before validating and storing it", async () => {
		const { authorization } = await adminSession();

		const body = await createdBody(
			authorization,
			validBody({ name: `  ${"a".repeat(80)} \t ` })
		);

		expect(body.name).toBe("a".repeat(80));
		expect((await storedUser(body.id))?.name).toBe("a".repeat(80));
	});

	it("responds 409 for an email that already exists", async () => {
		const { authorization } = await adminSession();
		await createUser({ email: "ada@arqueo.test" });
		const before = await usersCount();

		const response = await postUser(authorization, validBody());

		expectError(response, 409, "EMAIL_ALREADY_IN_USE");
		expect(await usersCount()).toBe(before);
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
});

describe("POST /v1/admin/users with unexpected input", () => {
	itRejectsSessionsThatChanged(CREATE_ENDPOINT);

	it.each(fieldValuePairs(WRONG_SHAPE_VALUES))(
		"responds 422 when %s is %j",
		async (field, value) => {
			const { authorization } = await adminSession();
			const before = await usersCount();

			const response = await postUser(
				authorization,
				validBody({ [field]: value })
			);

			expectValidationError(response, [field]);
			expect(await usersCount()).toBe(before);
		}
	);

	it.each(LITERAL_NAMES)("stores the name %j exactly as sent", async name => {
		const { authorization } = await adminSession();

		const body = await createdBody(authorization, validBody({ name }));

		expect(body.name).toBe(name);
		expect((await storedUser(body.id))?.name).toBe(name);
		expect(await usersRepository().count()).toBe(2);
	});

	it("trims line breaks and tabs around the name", async () => {
		const { authorization } = await adminSession();

		const body = await createdBody(
			authorization,
			validBody({ name: "\n\tAda Lovelace\r\n" })
		);

		expect(body.name).toBe("Ada Lovelace");
		expect((await storedUser(body.id))?.name).toBe("Ada Lovelace");
	});

	it.each(NAMES_ONE_OVER_THE_LIMIT)(
		"responds 422 for the name %j, one character over the limit",
		async name => {
			const { authorization } = await adminSession();
			const before = await usersCount();

			const response = await postUser(authorization, validBody({ name }));

			expectValidationError(response, ["name"]);
			expect(await usersCount()).toBe(before);
		}
	);

	it.each(BLANK_NAMES)("responds 422 for the blank name %j", async name => {
		const { authorization } = await adminSession();
		const before = await usersCount();

		const response = await postUser(authorization, validBody({ name }));

		expectValidationError(response, ["name"]);
		expect(await usersCount()).toBe(before);
	});

	it("responds 422 for a name with a NUL character and creates nothing", async () => {
		const { authorization } = await adminSession();
		const before = await usersCount();

		const response = await postUser(
			authorization,
			validBody({ name: "Ada\u0000Lovelace" })
		);

		expectValidationError(response, ["name"]);
		expect(await usersCount()).toBe(before);
	});

	it.each(INVALID_EMAILS)("responds 422 for the email %j", async email => {
		const { authorization } = await adminSession();
		const before = await usersCount();

		const response = await postUser(authorization, validBody({ email }));

		expectValidationError(response, ["email"]);
		expect(await usersCount()).toBe(before);
	});

	it("lowercases an email with an uppercase ñ and accents", async () => {
		const { authorization } = await adminSession();

		const body = await createdBody(
			authorization,
			validBody({ email: "ÑANDÚ@Arqueo.TEST" })
		);

		expect(body.email).toBe("ñandú@arqueo.test");
		expect((await storedUser(body.id))?.email).toBe("ñandú@arqueo.test");
		expectError(
			await postUser(
				authorization,
				validBody({ email: "ñandú@arqueo.test" })
			),
			409,
			"EMAIL_ALREADY_IN_USE"
		);
	});

	it("treats an email with a plus tag as a different email", async () => {
		const { authorization } = await adminSession();
		await createUser({ email: "ada@arqueo.test" });

		const body = await createdBody(
			authorization,
			validBody({ email: "ada+banco@arqueo.test" })
		);

		expect(body.email).toBe("ada+banco@arqueo.test");
		expect(await usersRepository().count()).toBe(3);
	});

	it("accepts an email with a 64 character local part", async () => {
		const { authorization } = await adminSession();
		const email = `${"a".repeat(64)}@arqueo.test`;

		const body = await createdBody(authorization, validBody({ email }));

		expect((await storedUser(body.id))?.email).toBe(email);
	});

	it("responds 422 for an email with a 65 character local part", async () => {
		const { authorization } = await adminSession();
		const before = await usersCount();

		const response = await postUser(
			authorization,
			validBody({ email: `${"a".repeat(65)}@arqueo.test` })
		);

		expectValidationError(response, ["email"]);
		expect(await usersCount()).toBe(before);
	});

	it("responds 409 when the admin uses their own email", async () => {
		const { user, authorization } = await adminSession();
		const before = await usersCount();

		const response = await postUser(
			authorization,
			validBody({ email: user.email.toUpperCase() })
		);

		expectError(response, 409, "EMAIL_ALREADY_IN_USE");
		expect(await usersCount()).toBe(before);
		expect((await storedUser(user.id))?.name).toBe(user.name);
	});

	it("responds 400 when the body is not JSON", async () => {
		const { authorization } = await adminSession();

		const response = await api()
			.post(USERS_PATH)
			.set("Authorization", authorization)
			.set("Content-Type", "application/json")
			.send("{not json");

		expectError(response, 400, "BAD_REQUEST");
	});

	it.each(NON_OBJECT_JSON_BODIES)(
		"responds 400 for the JSON body %s and creates nothing",
		async rawBody => {
			const { authorization } = await adminSession();
			const before = await usersCount();

			const response = await sendRaw(
				"post",
				USERS_PATH,
				authorization,
				rawBody
			);

			expectError(response, 400, "BAD_REQUEST");
			expect(await usersCount()).toBe(before);
		}
	);

	it.each(["text/plain", "application/x-www-form-urlencoded"])(
		"responds 415 for a body sent as %s and creates nothing",
		async contentType => {
			const { authorization } = await adminSession();
			const before = await usersCount();

			const response = await sendRaw(
				"post",
				USERS_PATH,
				authorization,
				JSON.stringify(validBody()),
				contentType
			);

			expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
			expect(await usersCount()).toBe(before);
		}
	);

	it("responds 413 for a body over the size limit and creates nothing", async () => {
		const { authorization } = await adminSession();
		const before = await usersCount();

		const response = await postUser(
			authorization,
			validBody({ name: OVERSIZED_NAME })
		);

		expectError(response, 413, "PAYLOAD_TOO_LARGE");
		expect(await usersCount()).toBe(before);
	});

	it("responds 422 when the body is missing", async () => {
		const { authorization } = await adminSession();

		const response = await api()
			.post(USERS_PATH)
			.set("Authorization", authorization);

		expectError(response, 422, "VALIDATION_FAILED");
	});

	it("responds 422 when the body is an array and creates nothing", async () => {
		const { authorization } = await adminSession();

		const response = await postUser(authorization, [validBody()]);

		expectError(response, 422, "VALIDATION_FAILED");
		expect(await usersRepository().count()).toBe(1);
	});

	it("responds 422 when the body is an empty array and creates nothing", async () => {
		const { authorization } = await adminSession();

		const response = await postUser(authorization, []);

		expectValidationError(response, ["name", "email", "isAdmin"]);
		expect(await usersRepository().count()).toBe(1);
	});

	it.each(PROTOTYPE_KEYS)(
		"never creates an admin through a %s key",
		async key => {
			const { authorization } = await adminSession();

			const response = await sendRaw(
				"post",
				USERS_PATH,
				authorization,
				prototypeBody(key, { isAdmin: true })
			);

			expect(response.status).toBeLessThan(500);
			expect(await activeAdminsCount()).toBe(1);
		}
	);

	it.each(PROTOTYPE_KEYS)(
		"responds 422 for a %s key like any other unknown field",
		async key => {
			const { authorization } = await adminSession();
			const before = await usersCount();

			const response = await sendRaw(
				"post",
				USERS_PATH,
				authorization,
				prototypeBody(key, { isAdmin: true })
			);

			expectUnknownFields(response, [key]);
			expect(await usersCount()).toBe(before);
		}
	);

	it("creates the user the body describes and ignores the query params", async () => {
		const { authorization } = await adminSession();

		const response = await api()
			.post(
				`${USERS_PATH}?isAdmin=true&email=otra@arqueo.test&id=${UNKNOWN_ID}`
			)
			.set("Authorization", authorization)
			.send(validBody());

		expect(response.status).toBe(201);
		const body = response.body as CreatedUserBody;
		expect(body).toMatchObject({
			email: "ada@arqueo.test",
			isAdmin: false
		});
		expect(body.id).not.toBe(UNKNOWN_ID);
		expect(await activeAdminsCount()).toBe(1);
	});

	it("creates the user with a trailing slash in the path", async () => {
		const { authorization } = await adminSession();

		const response = await api()
			.post(`${USERS_PATH}/`)
			.set("Authorization", authorization)
			.send(validBody());

		expect(response.status).toBe(201);
		expect(
			await usersRepository().countBy({ email: "ada@arqueo.test" })
		).toBe(1);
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
			postUser(authorization, validBody({ email: "Ada@arqueo.test" })),
			postUser(authorization, validBody({ email: " ADA@arqueo.test" }))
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

	it("keeps a single user with the email when it is reused while another admin deletes its owner", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		const owner = await createUser({ email: "ada@arqueo.test" });

		const [deleted, created] = await Promise.all([
			deleteUser(other.authorization, owner.id),
			postUser(authorization, validBody())
		]);

		expect(deleted.status).toBe(204);
		expect([201, 409]).toContain(created.status);
		if (created.status === 409)
			expectError(created, 409, "EMAIL_ALREADY_IN_USE");
		expect(await storedUser(owner.id)).toBeNull();
		expect(
			await usersRepository().countBy({ email: "ada@arqueo.test" })
		).toBe(created.status === 201 ? 1 : 0);
	});

	it("creates the user or answers 401 when the admin is deactivated while creating", async () => {
		const creator = await adminSession();
		const other = await adminSession();

		const [created, deactivated] = await Promise.all([
			postUser(creator.authorization, validBody()),
			deactivate(other.authorization, creator.user.id)
		]);

		expect(deactivated.status).toBe(204);
		expect([201, 401]).toContain(created.status);
		expect(
			await usersRepository().countBy({ email: "ada@arqueo.test" })
		).toBe(created.status === 201 ? 1 : 0);
		expectError(await getUsers(creator.authorization), 401, "UNAUTHORIZED");
	});
});

describe("GET /v1/admin/users", () => {
	itChecksSessionAndPermissions(LIST_ENDPOINT);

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
});

describe("GET /v1/admin/users with unexpected input", () => {
	itRejectsSessionsThatChanged(LIST_ENDPOINT);
	itRejectsBodiesThatAreNotJson(LIST_ENDPOINT);

	it("ignores a JSON body sent with the GET without breaking", async () => {
		const { authorization } = await adminSession();

		const response = await api()
			.get(USERS_PATH)
			.set("Authorization", authorization)
			.send({ anything: true });

		expect(response.status).toBe(200);
	});

	it("lists everyone and ignores filters and pagination in the query", async () => {
		const { user, authorization } = await adminSession();
		const active = await createUser();
		const inactive = await createUser({ deletedAt: new Date() });

		const response = await api()
			.get(
				`${USERS_PATH}?scope=active&isAdmin=true&limit=1&page=99&sort=-name`
			)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(idsOf(response).sort()).toEqual(
			[user.id, active.id, inactive.id].sort()
		);
	});

	it("lists the users with a trailing slash in the path", async () => {
		const { user, authorization } = await adminSession();

		const response = await api()
			.get(`${USERS_PATH}/`)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(idsOf(response)).toEqual([user.id]);
	});

	it("returns names with HTML, emojis and line breaks exactly as stored", async () => {
		const { authorization } = await adminSession();
		const names = ["<b>Ada</b> & Grace", "Ñandú 🚀", "Ada\nLovelace"];
		for (const name of names) await createUser({ name });

		const response = await getUsers(authorization);

		const listedNames = (response.body as UserBody[]).map(
			({ name }) => name
		);
		expect(listedNames).toEqual(expect.arrayContaining(names));
	});

	it("stops listing a user that another admin just deleted", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		const target = await createUser();

		await deleteUser(other.authorization, target.id);
		const response = await getUsers(authorization);

		expect(response.status).toBe(200);
		expect(idsOf(response)).not.toContain(target.id);
	});

	it("answers 200 while another admin deletes a user at the same time", async () => {
		const { user, authorization } = await adminSession();
		const other = await adminSession();
		const target = await createUser();

		const [listed, deleted] = await Promise.all([
			getUsers(authorization),
			deleteUser(other.authorization, target.id)
		]);

		expect(listed.status).toBe(200);
		expect(deleted.status).toBe(204);
		expect(idsOf(listed)).toEqual(
			expect.arrayContaining([user.id, other.user.id])
		);
		expect(idsOf(await getUsers(authorization))).not.toContain(target.id);
	});

	it("never exposes the password hash of deactivated users or admins", async () => {
		const { authorization } = await adminSession();
		await createUserWithPassword(DEFAULT_PASSWORD, {
			isAdmin: true,
			deletedAt: new Date()
		});
		await createUserWithPassword(DEFAULT_PASSWORD, {
			deletedAt: new Date()
		});

		const response = await getUsers(authorization);

		expect(response.status).toBe(200);
		expect(JSON.stringify(response.body)).not.toContain("password");
		expect(JSON.stringify(response.body)).not.toContain("$2");
	});
});

describe("GET /v1/admin/users/:id", () => {
	itChecksSessionAndPermissions(GET_ENDPOINT);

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
});

describe("GET /v1/admin/users/:id with unexpected input", () => {
	itRejectsSessionsThatChanged(GET_ENDPOINT);
	itHandlesManipulatedUrls(GET_ENDPOINT);
	itIgnoresAJsonBody(GET_ENDPOINT);
	itRejectsBodiesThatAreNotJson(GET_ENDPOINT);

	it("responds 404 after the user is deleted", async () => {
		const { authorization } = await adminSession();
		const target = await createUser();
		await usersRepository().delete(target.id);

		const response = await getUser(authorization, target.id);

		expectError(response, 404, "USER_NOT_FOUND");
	});

	it("returns the admin's own account", async () => {
		const { user, authorization } = await adminSession();

		const response = await getUser(authorization, user.id);

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({
			id: user.id,
			email: user.email,
			isAdmin: true,
			deletedAt: null
		});
		expect(JSON.stringify(response.body)).not.toContain("password");
	});

	it("returns the id in lowercase when it is asked in uppercase", async () => {
		const { authorization } = await adminSession();
		const target = await createUser();

		const response = await getUser(authorization, target.id.toUpperCase());

		expect(response.status).toBe(200);
		expect((response.body as UserBody).id).toBe(target.id);
	});

	it("answers 200 or 404, never a 500, while another admin deletes the user", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		const target = await createUser();

		const [read, deleted] = await Promise.all([
			getUser(authorization, target.id),
			deleteUser(other.authorization, target.id)
		]);

		expect(deleted.status).toBe(204);
		if (read.status === 200)
			expect((read.body as UserBody).id).toBe(target.id);
		else expectError(read, 404, "USER_NOT_FOUND");
	});
});

describe("PATCH /v1/admin/users/:id", () => {
	itChecksSessionAndPermissions(UPDATE_ENDPOINT);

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

		expect((await storedUser(target.id))?.password).toBe(target.password);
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

	it.each(fieldValuePairs(INVALID_VALUES))(
		"responds 422 when %s is %j",
		async (field, value) => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const response = await patchUser(authorization, target.id, {
				[field]: value
			});

			expectValidationError(response, [field]);
			expectUntouched(target, await storedUser(target.id));
		}
	);

	it("responds 422 when a password is sent", async () => {
		const { authorization } = await adminSession();
		const target = await createUserWithPassword();

		const response = await patchUser(authorization, target.id, {
			password: "elegida1"
		});

		expectError(response, 422, "VALIDATION_FAILED");
		expect((await storedUser(target.id))?.password).toBe(target.password);
	});

	it.each([
		["id", UNKNOWN_ID],
		["deletedAt", null],
		["unknown", "x"]
	])("responds 422 when the extra field %s is sent", async (field, value) => {
		const { authorization } = await adminSession();
		const target = await createUser();

		const response = await patchUser(authorization, target.id, {
			[field]: value
		});

		expectError(response, 422, "VALIDATION_FAILED");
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
		expect((await storedUser(other.id))?.email).toBe("taken@arqueo.test");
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

	it("responds 404 for a deactivated user", async () => {
		const { authorization } = await adminSession();
		const target = await createUser({ deletedAt: new Date() });

		const response = await patchUser(authorization, target.id, {
			name: "Nuevo"
		});

		expectError(response, 404, "USER_NOT_FOUND");
		expect((await storedUser(target.id))?.name).toBe(target.name);
	});
});

describe("PATCH /v1/admin/users/:id with unexpected input", () => {
	itRejectsSessionsThatChanged(UPDATE_ENDPOINT);
	itHandlesManipulatedUrls(UPDATE_ENDPOINT);

	it.each(fieldValuePairs(WRONG_SHAPE_VALUES))(
		"responds 422 when %s is %j",
		async (field, value) => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const response = await patchUser(authorization, target.id, {
				[field]: value
			});

			expectValidationError(response, [field]);
			expectUntouched(target, await storedUser(target.id));
		}
	);

	it("responds 422 for every field sent as null and changes nothing", async () => {
		const { authorization } = await adminSession();
		const target = await createUser();

		const response = await patchUser(authorization, target.id, {
			name: null,
			email: null,
			isAdmin: null
		});

		expectValidationError(response, ["name", "email", "isAdmin"]);
		expectUntouched(target, await storedUser(target.id));
	});

	it.each(LITERAL_NAMES)("stores the name %j exactly as sent", async name => {
		const { authorization } = await adminSession();
		const target = await createUser();

		const response = await patchUser(authorization, target.id, {
			name
		});

		expect(response.status).toBe(200);
		expect((await storedUser(target.id))?.name).toBe(name);
		expect(await usersRepository().count()).toBe(2);
	});

	it.each(NAMES_ONE_OVER_THE_LIMIT)(
		"responds 422 for the name %j, one character over the limit",
		async name => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const response = await patchUser(authorization, target.id, {
				name
			});

			expectValidationError(response, ["name"]);
			expectUntouched(target, await storedUser(target.id));
		}
	);

	it.each(BLANK_NAMES)("responds 422 for the blank name %j", async name => {
		const { authorization } = await adminSession();
		const target = await createUser();

		const response = await patchUser(authorization, target.id, { name });

		expectValidationError(response, ["name"]);
		expectUntouched(target, await storedUser(target.id));
	});

	it("responds 422 for a name with a NUL character and keeps the old name", async () => {
		const { authorization } = await adminSession();
		const target = await createUser();

		const response = await patchUser(authorization, target.id, {
			name: "Ada\u0000Lovelace"
		});

		expectValidationError(response, ["name"]);
		expectUntouched(target, await storedUser(target.id));
	});

	it.each(INVALID_EMAILS)("responds 422 for the email %j", async email => {
		const { authorization } = await adminSession();
		const target = await createUser();

		const response = await patchUser(authorization, target.id, { email });

		expectValidationError(response, ["email"]);
		expectUntouched(target, await storedUser(target.id));
	});

	it("lowercases a new email with an uppercase ñ and accents", async () => {
		const { authorization } = await adminSession();
		const target = await createUser();

		const response = await patchUser(authorization, target.id, {
			email: "ÑANDÚ@Arqueo.TEST"
		});

		expect(response.status).toBe(200);
		expect((await storedUser(target.id))?.email).toBe("ñandú@arqueo.test");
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

	it("accepts the email of a user that another admin just deleted", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		const target = await createUser();
		const previousOwner = await createUser({ email: "freed@arqueo.test" });
		await deleteUser(other.authorization, previousOwner.id);

		const response = await patchUser(authorization, target.id, {
			email: "freed@arqueo.test"
		});

		expect(response.status).toBe(200);
		expect((await storedUser(target.id))?.email).toBe("freed@arqueo.test");
	});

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

	it.each(NON_OBJECT_JSON_BODIES)(
		"responds 400 for the JSON body %s and changes nothing",
		async rawBody => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const response = await sendRaw(
				"patch",
				userPath(target.id),
				authorization,
				rawBody
			);

			expectError(response, 400, "BAD_REQUEST");
			expectUntouched(target, await storedUser(target.id));
		}
	);

	it("responds 415 for a body sent as text and changes nothing", async () => {
		const { authorization } = await adminSession();
		const target = await createUser();

		const response = await sendRaw(
			"patch",
			userPath(target.id),
			authorization,
			JSON.stringify({ name: "Renombrado" }),
			"text/plain"
		);

		expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
		expectUntouched(target, await storedUser(target.id));
	});

	it("responds 413 for a body over the size limit and changes nothing", async () => {
		const { authorization } = await adminSession();
		const target = await createUser();

		const response = await patchUser(authorization, target.id, {
			name: OVERSIZED_NAME
		});

		expectError(response, 413, "PAYLOAD_TOO_LARGE");
		expectUntouched(target, await storedUser(target.id));
	});

	it("responds 422 for an array body and changes nothing", async () => {
		const { authorization } = await adminSession();
		const target = await createUser();

		const response = await patchUser(authorization, target.id, [
			{ name: "Renombrado" }
		]);

		expectError(response, 422, "VALIDATION_FAILED");
		expectUntouched(target, await storedUser(target.id));
	});

	it("responds 422 for an empty array body like any body that is not an object", async () => {
		const { authorization } = await adminSession();
		const target = await createUser();

		const response = await patchUser(authorization, target.id, []);

		expectError(response, 422, "VALIDATION_FAILED");
	});

	it.each(PROTOTYPE_KEYS)(
		"never removes the role of the last admin through a %s key",
		async key => {
			const { user, authorization } = await adminSession();

			const response = await sendRaw(
				"patch",
				userPath(user.id),
				authorization,
				JSON.stringify({ [key]: { isAdmin: false } })
			);

			expect(response.status).toBeLessThan(500);
			expect((await storedUser(user.id))?.isAdmin).toBe(true);
		}
	);

	it.each(PROTOTYPE_KEYS)(
		"responds 422 for a %s key like any other unknown field",
		async key => {
			const { authorization } = await adminSession();
			const target = await createUser();

			const response = await sendRaw(
				"patch",
				userPath(target.id),
				authorization,
				JSON.stringify({ [key]: { isAdmin: true } })
			);

			expectUnknownFields(response, [key]);
		}
	);

	it("answers 200 to both clicks of a double clicked edit and stores it once", async () => {
		const { authorization } = await adminSession();
		const target = await createUser();
		const patch = { name: "Doble", email: "doble@arqueo.test" };

		const responses = await Promise.all([
			patchUser(authorization, target.id, patch),
			patchUser(authorization, target.id, patch)
		]);

		expect(sortedStatuses(responses)).toEqual([200, 200]);
		expect(await storedUser(target.id)).toMatchObject(patch);
		expect(
			await usersRepository().countBy({ email: "doble@arqueo.test" })
		).toBe(1);
	});

	it("keeps one of the two names, never a mix, when two admins rename the same user at once", async () => {
		const first = await adminSession();
		const second = await adminSession();
		const target = await createUser();

		const responses = await Promise.all([
			patchUser(first.authorization, target.id, { name: "Primera" }),
			patchUser(second.authorization, target.id, { name: "Segunda" })
		]);

		expect(sortedStatuses(responses)).toEqual([200, 200]);
		const stored = await storedUser(target.id);
		expect(["Primera", "Segunda"]).toContain(stored?.name);
		expect(stored?.email).toBe(target.email);
	});

	it("keeps both changes when two admins edit different fields of the same user at once", async () => {
		const first = await adminSession();
		const second = await adminSession();
		const target = await createUser();

		const responses = await Promise.all([
			patchUser(first.authorization, target.id, { name: "Primera" }),
			patchUser(second.authorization, target.id, {
				email: "segunda@arqueo.test"
			})
		]);

		expect(sortedStatuses(responses)).toEqual([200, 200]);
		expect(await storedUser(target.id)).toMatchObject({
			name: "Primera",
			email: "segunda@arqueo.test",
			isAdmin: false
		});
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

	it("leaves a single user with the email when an edit races a creation for it", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		const target = await createUser();

		const [edited, created] = await Promise.all([
			patchUser(authorization, target.id, { email: "ada@arqueo.test" }),
			postUser(other.authorization, validBody())
		]);

		expect([
			[200, 409],
			[201, 409]
		]).toContainEqual(sortedStatuses([edited, created]));
		const loser = edited.status === 409 ? edited : created;
		expectError(loser, 409, "EMAIL_ALREADY_IN_USE");
		expect(
			await usersRepository().countBy({ email: "ada@arqueo.test" })
		).toBe(1);
	});

	it("applies the edit before the deactivation or answers 404 after it", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		const target = await createUser();

		const [edited, deactivated] = await Promise.all([
			patchUser(authorization, target.id, { name: "Editado" }),
			deactivate(other.authorization, target.id)
		]);

		expect(deactivated.status).toBe(204);
		const stored = await storedUser(target.id);
		expect(stored?.deletedAt).toBeInstanceOf(Date);
		if (edited.status === 200) expect(stored?.name).toBe("Editado");
		else {
			expectError(edited, 404, "USER_NOT_FOUND");
			expect(stored?.name).toBe(target.name);
		}
	});

	it("answers 200 or 404, never a 500, when another admin deletes the user while editing", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		const target = await createUser();

		const [edited, deleted] = await Promise.all([
			patchUser(authorization, target.id, { name: "Editado" }),
			deleteUser(other.authorization, target.id)
		]);

		expect(deleted.status).toBe(204);
		if (edited.status !== 200) expectError(edited, 404, "USER_NOT_FOUND");
		expect(await storedUser(target.id)).toBeNull();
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

	it("responds 200 when removing isAdmin twice in a row from another admin", async () => {
		const { user, authorization } = await adminSession();
		const other = await createUser({ isAdmin: true });

		const first = await patchUser(authorization, other.id, {
			isAdmin: false
		});
		const second = await patchUser(authorization, other.id, {
			isAdmin: false
		});

		expect(first.status).toBe(200);
		expect(second.status).toBe(200);
		expect(await activeAdminsCount()).toBe(1);
		expect((await storedUser(user.id))?.isAdmin).toBe(true);
	});

	it("answers 200 to both clicks when removing isAdmin from another admin is double clicked", async () => {
		const { user, authorization } = await adminSession();
		const other = await createUser({ isAdmin: true });

		const responses = await Promise.all([
			patchUser(authorization, other.id, { isAdmin: false }),
			patchUser(authorization, other.id, { isAdmin: false })
		]);

		expect(sortedStatuses(responses)).toEqual([200, 200]);
		expect((await storedUser(other.id))?.isAdmin).toBe(false);
		expect((await storedUser(user.id))?.isAdmin).toBe(true);
	});

	it("lets the last admin set isAdmin false on a regular user", async () => {
		const { authorization } = await adminSession();
		const target = await createUser();

		const response = await patchUser(authorization, target.id, {
			isAdmin: false
		});

		expect(response.status).toBe(200);
		expect(await activeAdminsCount()).toBe(1);
	});

	it("lets the last admin send isAdmin true for themselves", async () => {
		const { user, authorization } = await adminSession();

		const response = await patchUser(authorization, user.id, {
			isAdmin: true
		});

		expect(response.status).toBe(200);
		expect((response.body as UserBody).isAdmin).toBe(true);
		expect((await getUsers(authorization)).status).toBe(200);
	});

	it("lets an admin edit their own name and email and keep the session", async () => {
		const { user, authorization } = await adminSession();

		const response = await patchUser(authorization, user.id, {
			name: "Yo Misma",
			email: "yo@arqueo.test"
		});

		expect(response.status).toBe(200);
		expect(await storedUser(user.id)).toMatchObject({
			name: "Yo Misma",
			email: "yo@arqueo.test",
			isAdmin: true
		});
		expect((await getUsers(authorization)).status).toBe(200);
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

	it("answers one 200 and one 409 when the only two admins demote themselves at once", async () => {
		const first = await adminSession();
		const second = await adminSession();

		const responses = await Promise.all([
			patchUser(first.authorization, first.user.id, { isAdmin: false }),
			patchUser(second.authorization, second.user.id, {
				isAdmin: false
			})
		]);

		expect(sortedStatuses(responses)).toEqual([200, 409]);
		const conflict = responses.find(({ status }) => status === 409);
		if (conflict) expectError(conflict, 409, "LAST_ADMIN");
		expect(await activeAdminsCount()).toBe(1);
	});

	it("leaves the other admin in charge when an admin demotes themselves while being demoted", async () => {
		const first = await adminSession();
		const second = await adminSession();

		const [ownRequest, otherRequest] = await Promise.all([
			patchUser(first.authorization, first.user.id, { isAdmin: false }),
			patchUser(second.authorization, first.user.id, { isAdmin: false })
		]);

		expect(otherRequest.status).toBe(200);
		expect([200, 403]).toContain(ownRequest.status);
		expect((await storedUser(first.user.id))?.isAdmin).toBe(false);
		expect((await storedUser(second.user.id))?.isAdmin).toBe(true);
	});

	it("keeps one active admin when one admin demotes the other while being deleted by them", async () => {
		const first = await adminSession();
		const second = await adminSession();

		const [demoted, deleted] = await Promise.all([
			patchUser(first.authorization, second.user.id, { isAdmin: false }),
			deleteUser(second.authorization, first.user.id)
		]);

		const statuses = [demoted.status, deleted.status];
		expect(statuses.every(status => status < 500)).toBe(true);
		expect(
			statuses.filter(status => status === 200 || status === 204)
		).toHaveLength(1);
		expect(await activeAdminsCount()).toBe(1);
	});
});

describe("POST /v1/admin/users/:id/reset-password", () => {
	itChecksSessionAndPermissions(RESET_ENDPOINT);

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
		const { password } = await resetPasswordBody(authorization, target.id);

		const withNew = await login(target.email, password);
		const withOld = await login(target.email, DEFAULT_PASSWORD);

		expect(withNew.status).toBe(200);
		expectError(withOld, 401, "INVALID_CREDENTIALS");
	});

	it("stores the new password hashed", async () => {
		const { authorization } = await adminSession();
		const target = await createUserWithPassword();
		const { password } = await resetPasswordBody(authorization, target.id);

		const stored = await storedUser(target.id);

		expect(stored?.password).not.toBe(target.password);
		expect(stored?.password).not.toContain(password);
		expect(stored?.password).toMatch(/^\$2[aby]\$\d{2}\$/);
	});

	it("closes the user's session: a token issued before the reset answers 401", async () => {
		const { authorization } = await adminSession();
		const target = await createUserWithPassword();
		const session = bearer(
			await signAccessToken(target.id, {
				issuedAt: new Date(Date.now() - ISSUED_BEFORE_THE_CHANGE_MS)
			})
		);

		await resetPassword(authorization, target.id);

		expect(await profileStatus(session)).toBe(401);
	});

	it("does not close the admin's own session when resetting someone else", async () => {
		const admin = await createUser({ isAdmin: true });
		const authorization = bearer(
			await signAccessToken(admin.id, {
				issuedAt: new Date(Date.now() - ISSUED_BEFORE_THE_CHANGE_MS)
			})
		);
		const target = await createUserWithPassword();

		await resetPassword(authorization, target.id);

		expect(await profileStatus(authorization)).toBe(200);
	});

	it("never exposes when the password changed", async () => {
		const { authorization } = await adminSession();
		const target = await createUserWithPassword();
		await resetPassword(authorization, target.id);

		const response = await getUser(authorization, target.id);

		expect(response.status).toBe(200);
		expect(keysOf(response.body)).not.toContain("passwordChangedAt");
		expect(JSON.stringify(response.body)).not.toContain(
			"passwordChangedAt"
		);
	});

	it("does not change other users' passwords", async () => {
		const { authorization } = await adminSession();
		const target = await createUserWithPassword();
		const bystander = await createUserWithPassword();

		await resetPassword(authorization, target.id);

		expect((await storedUser(bystander.id))?.password).toBe(
			bystander.password
		);
		expect((await login(bystander.email, DEFAULT_PASSWORD)).status).toBe(
			200
		);
	});

	it("responds 404 for a deactivated user and keeps its password", async () => {
		const { authorization } = await adminSession();
		const target = await createUserWithPassword(DEFAULT_PASSWORD, {
			deletedAt: new Date()
		});

		const response = await resetPassword(authorization, target.id);

		expectError(response, 404, "USER_NOT_FOUND");
		expect((await storedUser(target.id))?.password).toBe(target.password);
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
});

describe("POST /v1/admin/users/:id/reset-password with unexpected input", () => {
	itRejectsSessionsThatChanged(RESET_ENDPOINT);
	itHandlesManipulatedUrls(RESET_ENDPOINT);
	itIgnoresAJsonBody(RESET_ENDPOINT);
	itRejectsBodiesThatAreNotJson(RESET_ENDPOINT);

	it("generates the password and ignores one sent in the body", async () => {
		const { authorization } = await adminSession();
		const target = await createUserWithPassword();

		const response = await api()
			.post(`${userPath(target.id)}/reset-password`)
			.set("Authorization", authorization)
			.send({ password: "elegida1" });

		expect(response.status).toBe(200);
		const { password } = response.body as { password: string };
		expect(password).toMatch(PASSWORD_PATTERN);
		expect(password).not.toBe("elegida1");
		const stored = await storedUser(target.id);
		expect(compareSync("elegida1", stored?.password ?? "")).toBe(false);
		expect(compareSync(password, stored?.password ?? "")).toBe(true);
	});

	it("returns a different password each time", async () => {
		const { authorization } = await adminSession();
		const target = await createUserWithPassword();

		const first = await resetPassword(authorization, target.id);
		const second = await resetPassword(authorization, target.id);

		expect(first.status).toBe(200);
		expect(second.status).toBe(200);
		const secondPassword = (second.body as { password: string }).password;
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

	it("closes the admin's own session when they reset their own password", async () => {
		const admin = await createUserWithPassword(DEFAULT_PASSWORD, {
			isAdmin: true
		});
		const authorization = bearer(
			await signAccessToken(admin.id, {
				issuedAt: new Date(Date.now() - ISSUED_BEFORE_THE_CHANGE_MS)
			})
		);

		const response = await resetPassword(authorization, admin.id);

		expect(response.status).toBe(200);
		expectError(await getUsers(authorization), 401, "UNAUTHORIZED");
		const { password } = response.body as { password: string };
		const relogin = await login(admin.email, password);
		expect(relogin.status).toBe(200);
		expect(
			(
				await getUsers(
					bearer(
						(relogin.body as { accessToken: string }).accessToken
					)
				)
			).status
		).toBe(200);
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
				async password => (await login(target.email, password)).status
			)
		);
		expect(statuses.filter(status => status === 200)).toHaveLength(1);
	});

	it("responds 404 for a user that another admin just deleted", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		const target = await createUserWithPassword();
		await deleteUser(other.authorization, target.id);
		const before = await usersCount();

		const response = await resetPassword(authorization, target.id);

		expectError(response, 404, "USER_NOT_FOUND");
		expect(await storedUser(target.id)).toBeNull();
		expect(await usersCount()).toBe(before);
	});

	it("resets before the deactivation or answers 404 and keeps the password", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		const target = await createUserWithPassword();

		const [reset, deactivated] = await Promise.all([
			resetPassword(authorization, target.id),
			deactivate(other.authorization, target.id)
		]);

		expect(deactivated.status).toBe(204);
		const stored = await storedUser(target.id);
		expect(stored?.deletedAt).toBeInstanceOf(Date);
		if (reset.status === 200) {
			const { password } = reset.body as { password: string };
			expect(compareSync(password, stored?.password ?? "")).toBe(true);
		} else {
			expectError(reset, 404, "USER_NOT_FOUND");
			expect(stored?.password).toBe(target.password);
		}
	});

	it("answers 200 or 404, never a 500, when another admin deletes the user while resetting", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		const target = await createUserWithPassword();

		const [reset, deleted] = await Promise.all([
			resetPassword(authorization, target.id),
			deleteUser(other.authorization, target.id)
		]);

		expect(deleted.status).toBe(204);
		if (reset.status !== 200) expectError(reset, 404, "USER_NOT_FOUND");
		expect(await storedUser(target.id)).toBeNull();
	});
});

describe("PATCH /v1/admin/users/:id/deactivate", () => {
	itChecksSessionAndPermissions(DEACTIVATE_ENDPOINT);

	it("responds 204 without a body and marks deletedAt", async () => {
		const { authorization } = await adminSession();
		const target = await createUser();

		const response = await deactivate(authorization, target.id);

		expect(response.status).toBe(204);
		expect(response.body).toEqual({});
		expect(response.text).toBe("");
		expect((await storedUser(target.id))?.deletedAt).toBeInstanceOf(Date);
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
});

describe("PATCH /v1/admin/users/:id/deactivate with unexpected input", () => {
	itRejectsSessionsThatChanged(DEACTIVATE_ENDPOINT);
	itHandlesManipulatedUrls(DEACTIVATE_ENDPOINT);
	itIgnoresAJsonBody(DEACTIVATE_ENDPOINT);
	itRejectsBodiesThatAreNotJson(DEACTIVATE_ENDPOINT);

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
		expect((await storedUser(target.id))?.deletedAt).toBeInstanceOf(Date);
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

	it("deactivates a user that was reactivated a moment ago", async () => {
		const { authorization } = await adminSession();
		const target = await createUser({ deletedAt: new Date() });
		await reactivate(authorization, target.id);

		const response = await deactivate(authorization, target.id);

		expect(response.status).toBe(204);
		expect((await storedUser(target.id))?.deletedAt).toBeInstanceOf(Date);
	});

	it("responds 404 for a user that another admin just deleted", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		const target = await createUser();
		await deleteUser(other.authorization, target.id);

		const response = await deactivate(authorization, target.id);

		expectError(response, 404, "USER_NOT_FOUND");
		expect(await storedUser(target.id)).toBeNull();
	});

	it("lets an admin deactivate themselves while another admin remains", async () => {
		const { user, authorization } = await adminSession();
		await createUser({ isAdmin: true });

		const response = await deactivate(authorization, user.id);

		expect(response.status).toBe(204);
		expectError(await getUsers(authorization), 401, "UNAUTHORIZED");
	});

	it("answers 204 to both clicks when deactivating another admin is double clicked", async () => {
		const { user, authorization } = await adminSession();
		const other = await createUser({ isAdmin: true });

		const responses = await Promise.all([
			deactivate(authorization, other.id),
			deactivate(authorization, other.id)
		]);

		expect(sortedStatuses(responses)).toEqual([204, 204]);
		expect((await storedUser(other.id))?.deletedAt).toBeInstanceOf(Date);
		expect((await storedUser(user.id))?.deletedAt).toBeNull();
		expect(await activeAdminsCount()).toBe(1);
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

	it("keeps one active admin when the only two admins deactivate themselves at once", async () => {
		const first = await adminSession();
		const second = await adminSession();

		const responses = await Promise.all([
			deactivate(first.authorization, first.user.id),
			deactivate(second.authorization, second.user.id)
		]);

		expect(sortedStatuses(responses)).toEqual([204, 409]);
		const conflict = responses.find(({ status }) => status === 409);
		if (conflict) expectError(conflict, 409, "LAST_ADMIN");
		expect(await activeAdminsCount()).toBe(1);
	});

	it("leaves the user either active or deactivated, intact, when deactivate and reactivate race", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		const target = await createUser();

		const responses = await Promise.all([
			deactivate(authorization, target.id),
			reactivate(other.authorization, target.id)
		]);

		expect(sortedStatuses(responses)).toEqual([204, 204]);
		const stored = await storedUser(target.id);
		expect(stored).toMatchObject({
			name: target.name,
			email: target.email,
			password: target.password,
			isAdmin: false
		});
		expect(
			stored?.deletedAt === null || stored?.deletedAt instanceof Date
		).toBe(true);
	});

	it("answers 204 or 404, never a 500, when another admin deletes the user while deactivating", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		const target = await createUser();

		const [deactivated, deleted] = await Promise.all([
			deactivate(authorization, target.id),
			deleteUser(other.authorization, target.id)
		]);

		expect(deleted.status).toBe(204);
		if (deactivated.status !== 204)
			expectError(deactivated, 404, "USER_NOT_FOUND");
		expect(await storedUser(target.id)).toBeNull();
	});
});

describe("PATCH /v1/admin/users/:id/reactivate", () => {
	itChecksSessionAndPermissions(REACTIVATE_ENDPOINT);

	it("responds 204 and clears deletedAt", async () => {
		const { authorization } = await adminSession();
		const target = await createUser({ deletedAt: new Date() });

		const response = await reactivate(authorization, target.id);

		expect(response.status).toBe(204);
		expect(response.text).toBe("");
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

		expect((await login(target.email, DEFAULT_PASSWORD)).status).toBe(200);
	});

	it("restores the admin role of a reactivated admin", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		await deactivate(authorization, other.user.id);
		expectError(await getUsers(other.authorization), 401, "UNAUTHORIZED");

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

describe("PATCH /v1/admin/users/:id/reactivate with unexpected input", () => {
	itRejectsSessionsThatChanged(REACTIVATE_ENDPOINT);
	itHandlesManipulatedUrls(REACTIVATE_ENDPOINT);
	itIgnoresAJsonBody(REACTIVATE_ENDPOINT);
	itRejectsBodiesThatAreNotJson(REACTIVATE_ENDPOINT);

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

	it("responds 204 when an admin reactivates their own active account", async () => {
		const { user, authorization } = await adminSession();

		const response = await reactivate(authorization, user.id);

		expect(response.status).toBe(204);
		expect(await storedUser(user.id)).toMatchObject({
			isAdmin: true,
			deletedAt: null
		});
	});

	it("responds 404 for a user that another admin just deleted", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		const target = await createUser({ deletedAt: new Date() });
		await deleteUser(other.authorization, target.id);

		const response = await reactivate(authorization, target.id);

		expectError(response, 404, "USER_NOT_FOUND");
		expect(await storedUser(target.id)).toBeNull();
	});

	it("answers 204 or 404, never a 500, when another admin deletes the user while reactivating", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		const target = await createUser({ deletedAt: new Date() });

		const [reactivated, deleted] = await Promise.all([
			reactivate(authorization, target.id),
			deleteUser(other.authorization, target.id)
		]);

		expect(deleted.status).toBe(204);
		if (reactivated.status !== 204)
			expectError(reactivated, 404, "USER_NOT_FOUND");
		expect(await storedUser(target.id)).toBeNull();
	});
});

describe("DELETE /v1/admin/users/:id", () => {
	itChecksSessionAndPermissions(DELETE_ENDPOINT);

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
});

describe("DELETE /v1/admin/users/:id with unexpected input", () => {
	itRejectsSessionsThatChanged(DELETE_ENDPOINT);
	itHandlesManipulatedUrls(DELETE_ENDPOINT);
	itIgnoresAJsonBody(DELETE_ENDPOINT);
	itRejectsBodiesThatAreNotJson(DELETE_ENDPOINT);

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

	it("responds 404 for the old id of a user deleted and created again with the same email", async () => {
		const { authorization } = await adminSession();
		const other = await adminSession();
		const target = await createUser({ email: "ada@arqueo.test" });
		await deleteUser(other.authorization, target.id);
		const recreated = await createdBody(other.authorization, validBody());

		const response = await deleteUser(authorization, target.id);

		expectError(response, 404, "USER_NOT_FOUND");
		expect(await storedUser(recreated.id)).toMatchObject({
			email: "ada@arqueo.test",
			deletedAt: null
		});
	});

	it("lets an admin delete themselves while another admin remains", async () => {
		const { user, authorization } = await adminSession();
		await createUser({ isAdmin: true });

		const response = await deleteUser(authorization, user.id);

		expect(response.status).toBe(204);
		expect(await storedUser(user.id)).toBeNull();
		expectError(await getUsers(authorization), 401, "UNAUTHORIZED");
	});

	it("keeps one active admin when the only two admins delete themselves at once", async () => {
		const first = await adminSession();
		const second = await adminSession();

		const responses = await Promise.all([
			deleteUser(first.authorization, first.user.id),
			deleteUser(second.authorization, second.user.id)
		]);

		expect(sortedStatuses(responses)).toEqual([204, 409]);
		const conflict = responses.find(({ status }) => status === 409);
		if (conflict) expectError(conflict, 409, "LAST_ADMIN");
		expect(await activeAdminsCount()).toBe(1);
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

		expect(sortedStatuses(responses).every(status => status < 500)).toBe(
			true
		);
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

		expect(sortedStatuses(responses).every(status => status < 500)).toBe(
			true
		);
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

function itChecksSessionAndPermissions(endpoint: Endpoint): void {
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

		const response = await callEndpoint(endpoint, target.id, authorization);

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("responds 401 with an expired token", async () => {
		const admin = await createUser({ isAdmin: true });
		const target = await createUser();
		const token = await signAccessToken(admin.id, { expiresIn: -10 });

		const response = await callEndpoint(endpoint, target.id, bearer(token));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("responds 401 with a token signed with another secret", async () => {
		const admin = await createUser({ isAdmin: true });
		const target = await createUser();
		const token = await signAccessToken(admin.id, {
			secret: "another-secret"
		});

		const response = await callEndpoint(endpoint, target.id, bearer(token));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("responds 403 to a regular user without touching anything", async () => {
		const { authorization } = await createUserWithSession();
		const target = await createUser({ name: "Intacto" });
		const before = await usersCount();

		const response = await callEndpoint(endpoint, target.id, authorization);

		expectError(response, 403, "FORBIDDEN");
		expect(await usersCount()).toBe(before);
		const stored = await storedUser(target.id);
		expect(stored?.name).toBe("Intacto");
		expect(stored?.deletedAt).toBeNull();
		expect(stored?.password).toBe(target.password);
	});

	if (!endpoint.usesId) return;

	it.each(NOT_UUIDS)("responds 400 for the id %s", async id => {
		const { authorization } = await adminSession();

		const response = await callEndpoint(endpoint, id, authorization);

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

function itRejectsSessionsThatChanged(endpoint: Endpoint): void {
	it("responds 401 with the token of a deleted admin", async () => {
		const { user, authorization } = await adminSession();
		await createUser({ isAdmin: true });
		const target = await createEndpointTarget(endpoint);
		await usersRepository().delete(user.id);

		const response = await callEndpoint(endpoint, target.id, authorization);

		expectError(response, 401, "UNAUTHORIZED");
		expectUntouched(target, await storedUser(target.id));
	});

	it("responds 401 with the token of a deactivated admin", async () => {
		const { user, authorization } = await adminSession();
		await createUser({ isAdmin: true });
		const target = await createEndpointTarget(endpoint);
		await usersRepository().softDelete(user.id);

		const response = await callEndpoint(endpoint, target.id, authorization);

		expectError(response, 401, "UNAUTHORIZED");
		expectUntouched(target, await storedUser(target.id));
	});

	it("responds 403 and changes nothing when the admin lost the role between requests", async () => {
		const { user, authorization } = await adminSession();
		await createUser({ isAdmin: true });
		const target = await createEndpointTarget(endpoint);
		const before = await usersCount();
		await usersRepository().update(user.id, { isAdmin: false });

		const response = await callEndpoint(endpoint, target.id, authorization);

		expectError(response, 403, "FORBIDDEN");
		expect(await usersCount()).toBe(before);
		expectUntouched(target, await storedUser(target.id));
	});

	it("responds 401 with a token issued before the admin's password was reset", async () => {
		const admin = await createUser({ isAdmin: true });
		const authorization = bearer(
			await signAccessToken(admin.id, {
				issuedAt: new Date(Date.now() - ISSUED_BEFORE_THE_CHANGE_MS)
			})
		);
		await createUser({ isAdmin: true });
		const target = await createEndpointTarget(endpoint);
		await usersRepository().update(admin.id, {
			password: REPLACED_HASH,
			passwordChangedAt: new Date()
		});

		const response = await callEndpoint(endpoint, target.id, authorization);

		expectError(response, 401, "UNAUTHORIZED");
		expectUntouched(target, await storedUser(target.id));
	});
}

function itHandlesManipulatedUrls(endpoint: Endpoint): void {
	it("acts on the same user when the uuid comes in uppercase", async () => {
		const { authorization } = await adminSession();
		const target = await createEndpointTarget(endpoint);

		const response = await callPath(
			endpoint,
			endpoint.path(target.id.toUpperCase()),
			authorization
		);

		expect(response.status).toBe(endpoint.successStatus);
		await endpoint.expectApplied?.(target);
	});

	it("acts on the same user when a character of the id comes percent-encoded", async () => {
		const { authorization } = await adminSession();
		const target = await createEndpointTarget(endpoint);

		const response = await callPath(
			endpoint,
			endpoint.path(percentEncodeFirstCharacter(target.id)),
			authorization
		);

		expect(response.status).toBe(endpoint.successStatus);
		await endpoint.expectApplied?.(target);
	});

	it("acts on the user with a trailing slash in the path", async () => {
		const { authorization } = await adminSession();
		const target = await createEndpointTarget(endpoint);

		const response = await callPath(
			endpoint,
			`${endpoint.path(target.id)}/`,
			authorization
		);

		expect(response.status).toBe(endpoint.successStatus);
		await endpoint.expectApplied?.(target);
	});

	it("ignores unexpected query params and touches nobody else", async () => {
		const { authorization } = await adminSession();
		const target = await createEndpointTarget(endpoint);
		const bystander = await createUser();

		const response = await callPath(
			endpoint,
			`${endpoint.path(target.id)}?isAdmin=true&id=${bystander.id}&force=true&scope=all`,
			authorization
		);

		expect(response.status).toBe(endpoint.successStatus);
		await endpoint.expectApplied?.(target);
		expectUntouched(bystander, await storedUser(bystander.id));
		expect(await activeAdminsCount()).toBe(1);
	});

	it("responds 404 USER_NOT_FOUND for the id of a month and keeps the month", async () => {
		const { authorization } = await adminSession();
		const owner = await createUser();
		const period = await createPeriod(owner.id, 2026, 9);

		const response = await callEndpoint(endpoint, period.id, authorization);

		expectError(response, 404, "USER_NOT_FOUND");
		expect((await periodsOf(owner.id)).map(({ id }) => id)).toEqual([
			period.id
		]);
		expectUntouched(owner, await storedUser(owner.id));
	});

	it.each(LOOKALIKE_IDS)(
		"responds 400 for the id %s that only looks like a uuid",
		async id => {
			const { authorization } = await adminSession();
			const bystander = await createUser();

			const response = await callPath(
				endpoint,
				endpoint.path(id),
				authorization
			);

			expectError(response, 400, "BAD_REQUEST");
			expectUntouched(bystander, await storedUser(bystander.id));
		}
	);

	it("responds 404 NOT_FOUND for a double slash before the id", async () => {
		const { authorization } = await adminSession();
		const target = await createEndpointTarget(endpoint);

		const response = await callPath(
			endpoint,
			endpoint.path(`/${target.id}`),
			authorization
		);

		expectError(response, 404, "NOT_FOUND");
		expectUntouched(target, await storedUser(target.id));
	});

	it.each(UNKNOWN_IDS_OF_OTHER_VERSIONS)(
		"responds 404 USER_NOT_FOUND for the unknown %s uuid and changes nothing",
		async (_version, id) => {
			const { authorization } = await adminSession();
			const bystander = await createUser();
			const before = await usersCount();

			const response = await callEndpoint(endpoint, id, authorization);

			expectError(response, 404, "USER_NOT_FOUND");
			expect(await usersCount()).toBe(before);
			expectUntouched(bystander, await storedUser(bystander.id));
		}
	);
}

function itIgnoresAJsonBody(endpoint: Endpoint): void {
	it("ignores a JSON body that tries to change the user", async () => {
		const { authorization } = await adminSession();
		const target = await createEndpointTarget(endpoint);

		const response = await callPath(
			endpoint,
			endpoint.path(target.id),
			authorization,
			{
				name: "Cambiado",
				email: "cambiado@arqueo.test",
				isAdmin: true,
				password: "elegida1",
				deletedAt: null
			}
		);

		expect(response.status).toBe(endpoint.successStatus);
		await endpoint.expectApplied?.(target);
		const stored = await storedUser(target.id);
		if (stored)
			expect(stored).toMatchObject({
				name: target.name,
				email: target.email,
				isAdmin: false
			});
		expect(
			await usersRepository().countBy({ email: "cambiado@arqueo.test" })
		).toBe(0);
	});
}

function itRejectsBodiesThatAreNotJson(endpoint: Endpoint): void {
	it("responds 415 for a body sent as text and changes nothing", async () => {
		const { authorization } = await adminSession();
		const target = await createEndpointTarget(endpoint);
		const before = await usersCount();

		const response = await sendRaw(
			endpoint.method,
			endpoint.path(target.id),
			authorization,
			"isAdmin=true",
			"text/plain"
		);

		expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
		expect(await usersCount()).toBe(before);
		expectUntouched(target, await storedUser(target.id));
	});

	it("responds 400 for a malformed JSON body and changes nothing", async () => {
		const { authorization } = await adminSession();
		const target = await createEndpointTarget(endpoint);
		const before = await usersCount();

		const response = await sendRaw(
			endpoint.method,
			endpoint.path(target.id),
			authorization,
			'{"isAdmin": true,'
		);

		expectError(response, 400, "BAD_REQUEST");
		expect(await usersCount()).toBe(before);
		expectUntouched(target, await storedUser(target.id));
	});
}

function userPath(id: string): string {
	return `${USERS_PATH}/${id}`;
}

async function adminSession() {
	return await createUserWithSession({ isAdmin: true });
}

async function createEndpointTarget(endpoint: Endpoint): Promise<User> {
	return await createUser(endpoint.targetOverrides);
}

async function callEndpoint(
	endpoint: Endpoint,
	id: string,
	authorization?: string
) {
	return await callPath(endpoint, endpoint.path(id), authorization);
}

async function callPath(
	endpoint: Endpoint,
	path: string,
	authorization?: string,
	body: Record<string, unknown> | undefined = endpoint.body
) {
	const request = api()[endpoint.method](path);
	if (authorization !== undefined)
		void request.set("Authorization", authorization);
	if (body) void request.send(body);

	return await request;
}

async function sendRaw(
	method: Method,
	path: string,
	authorization: string,
	rawBody: string,
	contentType = "application/json"
) {
	return await api()
		[method](path)
		.set("Authorization", authorization)
		.set("Content-Type", contentType)
		.send(rawBody);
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

function expectUntouched(original: User, stored: User | null): void {
	expect(stored).toMatchObject({
		name: original.name,
		email: original.email,
		isAdmin: original.isAdmin,
		password: original.password,
		deletedAt: original.deletedAt ?? null
	});
}

function sortedStatuses(responses: Response[]): number[] {
	return responses.map(({ status }) => status).sort((a, b) => a - b);
}

function idsOf(response: Response): string[] {
	return (response.body as UserBody[]).map(({ id }) => id);
}

function fieldValuePairs(
	valuesByField: Record<string, unknown[]>
): (readonly [string, unknown])[] {
	return Object.entries(valuesByField).flatMap(([field, values]) =>
		values.map(value => [field, value] as const)
	);
}

function percentEncodeFirstCharacter(id: string): string {
	return `%${id.charCodeAt(0).toString(16)}${id.slice(1)}`;
}

function prototypeBody(key: string, value: Record<string, unknown>): string {
	return JSON.stringify(validBody()).replace(
		/}$/,
		`,${JSON.stringify(key)}:${JSON.stringify(value)}}`
	);
}

function validBody(overrides: Record<string, unknown> = {}) {
	return {
		name: "Ada Lovelace",
		email: "ada@arqueo.test",
		isAdmin: false,
		...overrides
	};
}
