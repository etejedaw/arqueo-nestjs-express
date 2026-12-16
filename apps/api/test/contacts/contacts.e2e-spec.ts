import { useTestApp } from "../helpers/app.helper";
import {
	bearer,
	createUserWithSession,
	signAccessToken
} from "../helpers/auth.helper";
import { Method, send, UNKNOWN_ID } from "../helpers/contacts.helper";
import {
	contactById,
	createContact,
	createInactiveContact,
	createUser,
	usersRepository
} from "../helpers/factories.helper";
import {
	expectError,
	expectUnknownFields,
	expectValidationError,
	keysOf
} from "../helpers/http.helper";

const CONTACT_KEYS = ["createdAt", "deletedAt", "id", "name", "updatedAt"];

useTestApp();

interface ContactBody {
	id: string;
	name: string;
	deletedAt: string | null;
}

function namesOf(body: unknown): string[] {
	return (body as ContactBody[]).map(({ name }) => name);
}

describe("session on every contacts endpoint", () => {
	it.each<[Method, string]>([
		["get", ""],
		["get", `/${UNKNOWN_ID}`],
		["post", ""],
		["patch", `/${UNKNOWN_ID}`],
		["patch", `/${UNKNOWN_ID}/deactivate`],
		["patch", `/${UNKNOWN_ID}/reactivate`]
	])(
		"%s /v1/contacts%s answers 401 without a session",
		async (method, path) => {
			expectError(
				await send(method, `/contacts${path}`),
				401,
				"UNAUTHORIZED"
			);
		}
	);

	it("answers 401 to a deactivated user", async () => {
		const user = await createUser();
		const authorization = bearer(await signAccessToken(user.id));
		await usersRepository().softDelete(user.id);

		expectError(await send("get", "/contacts", authorization), 401);
	});

	it("lets an admin manage only their own contacts", async () => {
		const { user, authorization } = await createUserWithSession({
			isAdmin: true
		});
		await createContact(user.id, { name: "Mío" });
		await createContact((await createUser()).id, { name: "Ajeno" });

		const response = await send("get", "/contacts", authorization);

		expect(namesOf(response.body)).toEqual(["Mío"]);
	});
});

describe("GET /v1/contacts", () => {
	it("lists the active contacts by name, ignoring case and accents", async () => {
		const { user, authorization } = await createUserWithSession();
		for (const name of ["prici", "Zoe", "Álvaro", "Beto"])
			await createContact(user.id, { name });
		await createInactiveContact(user.id, { name: "Ana" });

		for (const query of ["", "?scope=active"]) {
			const response = await send(
				"get",
				`/contacts${query}`,
				authorization
			);

			expect(response.status).toBe(200);
			expect(namesOf(response.body)).toEqual([
				"Álvaro",
				"Beto",
				"prici",
				"Zoe"
			]);
		}
	});

	it("includes the deactivated contacts with scope=all", async () => {
		const { user, authorization } = await createUserWithSession();
		await createContact(user.id, { name: "Prici" });
		await createInactiveContact(user.id, { name: "Ana" });

		const response = await send(
			"get",
			"/contacts?scope=all",
			authorization
		);

		expect(namesOf(response.body)).toEqual(["Ana", "Prici"]);
		expect(
			(response.body as ContactBody[]).map(({ deletedAt }) => deletedAt)
		).toEqual([expect.any(String), null]);
	});

	it.each(["none", "ALL", ""])("rejects the scope %p", async scope => {
		const { authorization } = await createUserWithSession();

		expectValidationError(
			await send("get", `/contacts?scope=${scope}`, authorization),
			["scope"]
		);
	});
});

describe("GET /v1/contacts/:id", () => {
	it("answers a contact with exactly the documented fields, without its email", async () => {
		const { user, authorization } = await createUserWithSession();
		const contact = await createContact(user.id, {
			email: "prici@arqueo.test"
		});

		const response = await send(
			"get",
			`/contacts/${contact.id}`,
			authorization
		);

		expect(response.status).toBe(200);
		expect(keysOf(response.body)).toEqual(CONTACT_KEYS);
		expect(response.body).toMatchObject({
			id: contact.id,
			name: "Prici",
			deletedAt: null
		});
	});

	it("answers a deactivated contact", async () => {
		const { user, authorization } = await createUserWithSession();
		const contact = await createInactiveContact(user.id);

		const response = await send(
			"get",
			`/contacts/${contact.id}`,
			authorization
		);

		expect((response.body as ContactBody).deletedAt).toEqual(
			expect.any(String)
		);
	});
});

describe("contacts that cannot be reached by id", () => {
	it.each<[Method, string]>([
		["get", ""],
		["patch", ""],
		["patch", "/deactivate"],
		["patch", "/reactivate"]
	])("%s /v1/contacts/:id%s", async (method, path) => {
		const { authorization } = await createUserWithSession();
		const foreign = await createContact((await createUser()).id);
		const body =
			path === "" && method === "patch" ? { name: "X" } : undefined;

		for (const id of [UNKNOWN_ID, foreign.id])
			expectError(
				await send(
					method,
					`/contacts/${id}${path}`,
					authorization,
					body
				),
				404,
				"CONTACT_NOT_FOUND"
			);
		expectError(
			await send(method, `/contacts/abc${path}`, authorization, body),
			400,
			"BAD_REQUEST"
		);
		expect(await contactById(foreign.id)).toMatchObject({
			name: "Prici",
			deletedAt: null
		});
	});
});

describe("POST /v1/contacts", () => {
	it("creates a contact of the user with its name trimmed", async () => {
		const { user, authorization } = await createUserWithSession();

		const response = await send("post", "/contacts", authorization, {
			name: "  Ñusta Pérez 🌵 "
		});

		expect(response.status).toBe(201);
		expect(keysOf(response.body)).toEqual(CONTACT_KEYS);
		expect(response.body).toMatchObject({
			name: "Ñusta Pérez 🌵",
			deletedAt: null
		});
		expect(
			await contactById((response.body as ContactBody).id)
		).toMatchObject({ ownerUserId: user.id, email: null });
	});

	it.each([
		undefined,
		null,
		"",
		"   ",
		"🌵",
		9,
		["Prici"],
		"a".repeat(81),
		"Pri\u0000ci"
	])("rejects the name %p", async name => {
		const { authorization } = await createUserWithSession();

		expectValidationError(
			await send("post", "/contacts", authorization, { name }),
			["name"]
		);
	});

	it("accepts 80 characters and two contacts with the same name", async () => {
		const { authorization } = await createUserWithSession();
		const body = { name: "a".repeat(80) };

		const responses = await Promise.all([
			send("post", "/contacts", authorization, body),
			send("post", "/contacts", authorization, body)
		]);

		expect(responses.map(({ status }) => status)).toEqual([201, 201]);
	});

	it("rejects the email and the owner", async () => {
		const { authorization } = await createUserWithSession();

		expectUnknownFields(
			await send("post", "/contacts", authorization, {
				name: "Prici",
				email: "prici@arqueo.test",
				ownerUserId: UNKNOWN_ID
			}),
			["email", "ownerUserId"]
		);
	});
});

describe("PATCH /v1/contacts/:id", () => {
	it("renames the contact and changes nothing with an empty body", async () => {
		const { user, authorization } = await createUserWithSession();
		const { id } = await createContact(user.id);

		const renamed = await send("patch", `/contacts/${id}`, authorization, {
			name: " Priscila "
		});
		const same = await send("patch", `/contacts/${id}`, authorization, {});

		expect(renamed.status).toBe(200);
		expect(renamed.body).toMatchObject({ id, name: "Priscila" });
		expect(same.body).toMatchObject({ id, name: "Priscila" });
		expect((await contactById(id))?.name).toBe("Priscila");
	});

	it.each([null, "", "!!", 9])("rejects the name %p", async name => {
		const { user, authorization } = await createUserWithSession();
		const { id } = await createContact(user.id);

		expectValidationError(
			await send("patch", `/contacts/${id}`, authorization, { name }),
			["name"]
		);
	});

	it("answers 404 for a deactivated contact", async () => {
		const { user, authorization } = await createUserWithSession();
		const { id } = await createInactiveContact(user.id);

		expectError(
			await send("patch", `/contacts/${id}`, authorization, {
				name: "Otra"
			}),
			404,
			"CONTACT_NOT_FOUND"
		);
	});
});

describe("PATCH /v1/contacts/:id/deactivate and /reactivate", () => {
	it("deactivates and reactivates, also when it is repeated", async () => {
		const { user, authorization } = await createUserWithSession();
		const { id } = await createContact(user.id);

		for (const [action, isActive] of [
			["deactivate", false],
			["deactivate", false],
			["reactivate", true],
			["reactivate", true]
		] as const) {
			const response = await send(
				"patch",
				`/contacts/${id}/${action}`,
				authorization
			);

			expect(response.status).toBe(204);
			expect(response.body).toEqual({});
			expect((await contactById(id))?.deletedAt === null).toBe(isActive);
		}
	});

	it("keeps the first deactivation date when it is repeated", async () => {
		const { user, authorization } = await createUserWithSession();
		const { id } = await createInactiveContact(user.id);
		const before = await contactById(id);

		await send("patch", `/contacts/${id}/deactivate`, authorization);

		expect((await contactById(id))?.deletedAt).toEqual(before?.deletedAt);
	});

	it("answers every simultaneous click", async () => {
		const { user, authorization } = await createUserWithSession();
		const { id } = await createContact(user.id);

		const responses = await Promise.all(
			["deactivate", "reactivate", "deactivate", "deactivate"].map(
				action =>
					send("patch", `/contacts/${id}/${action}`, authorization)
			)
		);

		expect(responses.map(({ status }) => status)).toEqual([
			204, 204, 204, 204
		]);
	});
});
