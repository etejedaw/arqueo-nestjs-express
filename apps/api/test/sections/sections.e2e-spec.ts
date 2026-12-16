import type { Response, Test } from "supertest";
import { DataSource, QueryRunner } from "typeorm";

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
import { createPeriod, createSection } from "../helpers/factories.helper";
import {
	createTransaction,
	sectionsOf,
	usersRepository
} from "../helpers/factories.helper";
import {
	expectError,
	expectUnknownFields,
	expectValidationError,
	keysOf
} from "../helpers/http.helper";

const YEAR = 2026;
const MONTH = 9;
const CODES_PATH = "/v1/sections/codes";
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const SECTION_CODE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_NAME_LENGTH = 80;
const MAX_DESCRIPTION_LENGTH = 500;
const MAX_CODE_LENGTH = 80;
const MAX_INT = 2_147_483_647;
const SECTION_RESPONSE_KEYS = [
	"code",
	"countsInTotal",
	"defaultContactId",
	"description",
	"id",
	"name",
	"recurringByDefault",
	"shareType",
	"shareValue",
	"sortOrder",
	"type"
];
const INVALID_MONTHS = ["0", "13", "-1", "abc", "9.5"];
const INVALID_YEARS = ["1999", "2101", "abc", "2026.5", "-2026"];
const NOT_UUIDS = ["abc", "123", "00000000-0000-0000-0000", "null"];
const INVALID_CODES = [
	"Mayusculas",
	"con espacios",
	"tildé",
	"-inicio",
	"fin-",
	"doble--guion",
	"",
	"under_score",
	"a/b"
];
const CONTRACT_INVALID_VALUES: Record<string, unknown[]> = {
	name: [9, "", "!!!"],
	type: ["other", ""],
	description: [9],
	sortOrder: [9.5, -1],
	countsInTotal: ["true"],
	recurringByDefault: ["true"],
	shareType: ["other"],
	shareValue: [9.5, -1],
	code: [9],
	connect: ["false"]
};
const WRONG_SHAPE_VALUES: Record<string, unknown[]> = {
	name: [true, null, [], ["Hogar"], {}, { a: 1 }, "   ", "\n\t"],
	type: [null, 9, [], {}, "INCOME", "Expense", " expense "],
	description: [true, [], ["a"], {}],
	sortOrder: [
		"9",
		null,
		true,
		[],
		[1],
		{},
		"abc",
		2_147_483_648,
		1e20,
		"1e3"
	],
	countsInTotal: ["false", 0, 1, null, [], {}, "sí"],
	recurringByDefault: ["true", "false", 0, 1, null, [], {}, "sí"],
	shareType: [null, 9, [], {}, "PERCENT", " fixed "],
	shareValue: ["9", null, true, [], {}, "abc", 1e20, "50%"],
	code: [true, [], {}, " mi-codigo ", "mi-código", "Mi-Codigo"],
	connect: ["true", 0, 1, [], {}, "no"]
};
const ANOTHER_RESOURCE_KINDS = ["period", "user", "transaction"] as const;
const MALFORMED_IDS = [
	"{00000000-0000-4000-8000-000000000000}",
	"00000000000040008000000000000000",
	"00000000-0000-4000-8000-000000000000%20",
	"00000000-0000-4000-8000-0000000000000",
	"undefined"
];
const NULLABLE_PATCH_FIELDS = [
	"sortOrder",
	"countsInTotal",
	"recurringByDefault",
	"shareType",
	"shareValue"
];
const FORBIDDEN_PATCH_FIELDS: [string, unknown][] = [
	["code", "otro-codigo"],
	["type", "income"],
	["connect", false],
	["periodId", UNKNOWN_ID],
	["id", UNKNOWN_ID],
	["unknown", "x"]
];

interface SectionBody {
	id: string;
	code: string;
	name: string;
	description: string | null;
	type: string;
	sortOrder: number;
	countsInTotal: boolean;
	recurringByDefault: boolean;
	shareType: string;
	shareValue: number;
}

interface CodeBody {
	code: string;
	name: string;
}

useTestApp();

function sectionsPath(year: number | string, month: number | string): string {
	return `/v1/periods/${year}/${month}/sections`;
}

function sectionPath(
	year: number | string,
	month: number | string,
	id: string
): string {
	return `${sectionsPath(year, month)}/${id}`;
}

async function setupMonth(
	year = YEAR,
	month = MONTH
): Promise<{
	user: User;
	authorization: string;
	periodId: string;
}> {
	const { user, authorization } = await createUserWithSession();
	const period = await createPeriod(user.id, year, month);

	return { user, authorization, periodId: period.id };
}

function validBody(overrides: Record<string, unknown> = {}) {
	return { name: "Egresos Hogar", type: "expense", ...overrides };
}

async function postSection(
	authorization: string,
	body: unknown,
	year: number | string = YEAR,
	month: number | string = MONTH
) {
	return await api()
		.post(sectionsPath(year, month))
		.set("Authorization", authorization)
		.send(body as object);
}

async function patchSection(
	authorization: string,
	id: string,
	body: unknown,
	year: number | string = YEAR,
	month: number | string = MONTH
) {
	return await api()
		.patch(sectionPath(year, month, id))
		.set("Authorization", authorization)
		.send(body as object);
}

async function deleteSection(
	authorization: string,
	id: string,
	year: number | string = YEAR,
	month: number | string = MONTH
) {
	return await api()
		.delete(sectionPath(year, month, id))
		.set("Authorization", authorization);
}

async function getSections(
	authorization: string,
	year: number | string = YEAR,
	month: number | string = MONTH
) {
	return await api()
		.get(sectionsPath(year, month))
		.set("Authorization", authorization);
}

async function getCodes(authorization: string) {
	return await api().get(CODES_PATH).set("Authorization", authorization);
}

async function createdCode(
	authorization: string,
	body: Record<string, unknown>,
	year = YEAR,
	month = MONTH
): Promise<string> {
	const response = await postSection(authorization, body, year, month);
	expect(response.status).toBe(201);

	return (response.body as SectionBody).code;
}

async function transactionsOf(sectionId: string): Promise<Transaction[]> {
	return await testApp()
		.get(DataSource)
		.getRepository(Transaction)
		.find({ where: { sectionId } });
}

async function sectionById(id: string): Promise<Section | null> {
	return await testApp()
		.get(DataSource)
		.getRepository(Section)
		.findOne({ where: { id } });
}

function withSession(request: Test, authorization?: string): Test {
	return authorization === undefined
		? request
		: request.set("Authorization", authorization);
}

async function deleteUser(userId: string): Promise<void> {
	await testApp().get(DataSource).getRepository(User).delete({ id: userId });
}

describe("session on every sections endpoint", () => {
	const ENDPOINTS: [string, (authorization?: string) => Test][] = [
		[
			"GET list",
			authorization =>
				withSession(api().get(sectionsPath(YEAR, MONTH)), authorization)
		],
		[
			"POST create",
			authorization =>
				withSession(
					api().post(sectionsPath(YEAR, MONTH)),
					authorization
				).send(validBody())
		],
		[
			"PATCH update",
			authorization =>
				withSession(
					api().patch(sectionPath(YEAR, MONTH, UNKNOWN_ID)),
					authorization
				).send({})
		],
		[
			"DELETE remove",
			authorization =>
				withSession(
					api().delete(sectionPath(YEAR, MONTH, UNKNOWN_ID)),
					authorization
				)
		],
		[
			"GET codes",
			authorization => withSession(api().get(CODES_PATH), authorization)
		]
	];

	it.each(ENDPOINTS)("rejects %s without a token", async (_label, send) => {
		await setupMonth();

		expectError(await send(), 401, "UNAUTHORIZED");
	});

	it.each(ENDPOINTS)(
		"rejects %s with a garbage token",
		async (_label, send) => {
			await setupMonth();

			expectError(
				await send("Bearer esto.no.es-un-jwt"),
				401,
				"UNAUTHORIZED"
			);
		}
	);

	it.each(ENDPOINTS)(
		"rejects %s with a token of a deleted user",
		async (_label, send) => {
			const { user, authorization } = await setupMonth();
			await deleteUser(user.id);

			expectError(await send(authorization), 401, "UNAUTHORIZED");
		}
	);

	it.each(ENDPOINTS)(
		"rejects %s with a token of a user that never existed",
		async (_label, send) => {
			await setupMonth();

			expectError(
				await send(bearer(await signAccessToken(UNKNOWN_ID))),
				401,
				"UNAUTHORIZED"
			);
		}
	);

	it.each([
		"Basic dXNlcjpwYXNz",
		"Bearer",
		"Bearer ",
		"bearer abc",
		"Token abc"
	])("rejects the authorization header %p", async header => {
		await setupMonth();

		const response = await api()
			.get(sectionsPath(YEAR, MONTH))
			.set("Authorization", header);

		expectError(response, 401, "UNAUTHORIZED");
	});
});

describe("GET /v1/periods/:year/:month/sections", () => {
	it("returns an empty list for a month without sections", async () => {
		const { authorization } = await setupMonth();

		const response = await getSections(authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual([]);
	});

	it("lists the sections ordered by sortOrder and then by creation", async () => {
		const { authorization, periodId } = await setupMonth();
		const third = await createSection(periodId, {
			code: "tercera",
			name: "Tercera",
			sortOrder: 2
		});
		const first = await createSection(periodId, {
			code: "primera",
			name: "Primera",
			sortOrder: 0
		});
		const second = await createSection(periodId, {
			code: "segunda",
			name: "Segunda",
			sortOrder: 1
		});
		const secondTied = await createSection(periodId, {
			code: "segunda-b",
			name: "Segunda B",
			sortOrder: 1
		});

		const response = await getSections(authorization);

		expect(response.status).toBe(200);
		expect((response.body as SectionBody[]).map(({ id }) => id)).toEqual([
			first.id,
			second.id,
			secondTied.id,
			third.id
		]);
	});

	it("returns each section with exactly the documented fields", async () => {
		const { authorization, periodId } = await setupMonth();
		const section = await createSection(periodId, {
			code: "egresos-hogar",
			name: "Egresos Hogar",
			description: "Gastos fijos de la casa",
			type: "expense",
			sortOrder: 1,
			countsInTotal: false,
			recurringByDefault: true,
			shareType: "fixed",
			shareValue: 150_000
		});

		const response = await getSections(authorization);

		expect(response.status).toBe(200);
		const [body] = response.body as SectionBody[];
		expect(keysOf(body)).toEqual(SECTION_RESPONSE_KEYS);
		expect(body).toEqual({
			id: section.id,
			code: "egresos-hogar",
			name: "Egresos Hogar",
			description: "Gastos fijos de la casa",
			type: "expense",
			sortOrder: 1,
			countsInTotal: false,
			recurringByDefault: true,
			shareType: "fixed",
			shareValue: 150_000,
			defaultContactId: null
		});
	});

	it("does not list the sections of other months", async () => {
		const { user, authorization, periodId } = await setupMonth();
		const otherPeriod = await createPeriod(user.id, YEAR, MONTH + 1);
		await createSection(periodId, { code: "este-mes" });
		await createSection(otherPeriod.id, { code: "otro-mes" });

		const response = await getSections(authorization);

		expect(
			(response.body as SectionBody[]).map(({ code }) => code)
		).toEqual(["este-mes"]);
	});

	it("answers 404 when the month does not exist", async () => {
		const { authorization } = await setupMonth();

		expectError(
			await getSections(authorization, YEAR, MONTH + 1),
			404,
			"PERIOD_NOT_FOUND"
		);
	});

	it("answers 404 for the month of another user, without revealing it", async () => {
		const { authorization } = await createUserWithSession();
		const { user: owner, periodId } = await setupMonth();
		await createSection(periodId, { code: "privada" });
		expect(owner.id).toBeDefined();

		const response = await getSections(authorization);

		expectError(response, 404, "PERIOD_NOT_FOUND");
	});

	it.each(INVALID_MONTHS)("answers 400 for the month %p", async month => {
		const { authorization } = await setupMonth();

		expectError(await getSections(authorization, YEAR, month), 400);
	});

	it.each(INVALID_YEARS)("answers 400 for the year %p", async year => {
		const { authorization } = await setupMonth();

		expectError(await getSections(authorization, year, MONTH), 400);
	});

	it("reads the month 09 as September", async () => {
		const { authorization, periodId } = await setupMonth();
		await createSection(periodId, { code: "septiembre" });

		const response = await getSections(authorization, YEAR, "09");

		expect(response.status).toBe(200);
		expect(response.body).toHaveLength(1);
	});

	it("answers 404 to an admin for the month of another user", async () => {
		const { periodId } = await setupMonth();
		await createSection(periodId, { code: "privada" });
		const { authorization } = await createUserWithSession({
			isAdmin: true
		});

		const response = await getSections(authorization);

		expectError(response, 404, "PERIOD_NOT_FOUND");
	});
});

describe("GET /v1/periods/:year/:month/sections with unexpected input", () => {
	it.each([
		["the month 00", "00", "INVALID_PERIOD"],
		["the month 9.0", "9.0", "BAD_REQUEST"],
		["a month with a plus sign", "+9", "BAD_REQUEST"],
		["a hexadecimal month", "0x9", "BAD_REQUEST"],
		["a month in exponent notation", "9e0", "BAD_REQUEST"],
		["a month with an encoded space", "%209", "BAD_REQUEST"],
		["a month in Arabic-Indic digits", "%D9%A9", "BAD_REQUEST"]
	])("answers 400 for %s", async (_, month, code) => {
		const { authorization, periodId } = await setupMonth();
		await createSection(periodId);

		expectError(await getSections(authorization, YEAR, month), 400, code);
	});

	it("reads the year 02026 as 2026", async () => {
		const { authorization, periodId } = await setupMonth();
		const section = await createSection(periodId);

		const response = await getSections(authorization, "02026", MONTH);

		expect(response.status).toBe(200);
		expect((response.body as SectionBody[]).map(({ id }) => id)).toEqual([
			section.id
		]);
	});

	it("lists the sections with a trailing slash", async () => {
		const { authorization, periodId } = await setupMonth();
		const section = await createSection(periodId);

		const response = await api()
			.get(`${sectionsPath(YEAR, MONTH)}/`)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect((response.body as SectionBody[]).map(({ id }) => id)).toEqual([
			section.id
		]);
	});

	it("ignores query params that try to pick the month of another user", async () => {
		const { authorization, periodId } = await setupMonth();
		const own = await createSection(periodId, { code: "propia" });
		const { user: other } = await createUserWithSession();
		const otherPeriod = await createPeriod(other.id, YEAR, MONTH);
		await createSection(otherPeriod.id, { code: "ajena" });

		const response = await api()
			.get(sectionsPath(YEAR, MONTH))
			.query({ periodId: otherPeriod.id, userId: other.id })
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect((response.body as SectionBody[]).map(({ id }) => id)).toEqual([
			own.id
		]);
	});

	it("answers 400 for the id of the period in place of the year", async () => {
		const { authorization, periodId } = await setupMonth();

		const response = await getSections(authorization, periodId, MONTH);

		expectError(response, 400, "BAD_REQUEST");
	});

	it("answers 404 for the sections of a month another tab just deleted", async () => {
		const { authorization, periodId } = await setupMonth();
		await createSection(periodId);
		await deletePeriod(authorization);

		const response = await getSections(authorization);

		expectError(response, 404, "PERIOD_NOT_FOUND");
	});

	it("rejects the token of a user deactivated meanwhile", async () => {
		const { user, authorization, periodId } = await setupMonth();
		await createSection(periodId);
		await usersRepository().softDelete(user.id);

		expectError(await getSections(authorization), 401, "UNAUTHORIZED");
	});

	it("keeps listing after the admin role is removed meanwhile", async () => {
		const { user, authorization, periodId } = await setupAdminMonth();
		await createSection(periodId);
		await usersRepository().update(user.id, { isAdmin: false });

		const response = await getSections(authorization);

		expect(response.status).toBe(200);
		expect(response.body).toHaveLength(1);
	});

	it("keeps listing with the same token after the password is reset meanwhile", async () => {
		const { user, authorization, periodId } = await setupMonth();
		await createSection(periodId);
		await resetPasswordOf(user.id);

		const response = await getSections(authorization);

		expect(response.status).toBe(200);
		expect(response.body).toHaveLength(1);
	});
});

describe("POST /v1/periods/:year/:month/sections", () => {
	describe("creating", () => {
		it("creates a section with the defaults and persists it", async () => {
			const { authorization, periodId } = await setupMonth();

			const response = await postSection(authorization, validBody());

			expect(response.status).toBe(201);
			expect(keysOf(response.body)).toEqual(SECTION_RESPONSE_KEYS);
			expect(response.body).toEqual({
				id: expect.any(String) as string,
				code: "egresos-hogar",
				name: "Egresos Hogar",
				description: null,
				type: "expense",
				sortOrder: 0,
				countsInTotal: true,
				recurringByDefault: false,
				shareType: "percent",
				shareValue: 100,
				defaultContactId: null
			});
			const [stored] = await sectionsOf(periodId);
			expect(stored).toMatchObject({
				id: (response.body as SectionBody).id,
				code: "egresos-hogar",
				name: "Egresos Hogar",
				description: null,
				type: "expense",
				sortOrder: 0,
				countsInTotal: true,
				recurringByDefault: false,
				shareType: "percent",
				periodId
			});
			expect(String(stored.shareValue)).toBe("100");
		});

		it("creates a section with every field sent", async () => {
			const { authorization, periodId } = await setupMonth();

			const response = await postSection(authorization, {
				name: "Sueldo",
				type: "income",
				description: "Lo que entra",
				sortOrder: 3,
				countsInTotal: false,
				recurringByDefault: true,
				shareType: "fixed",
				shareValue: 150_000
			});

			expect(response.status).toBe(201);
			expect(response.body).toEqual({
				id: expect.any(String) as string,
				code: "sueldo",
				name: "Sueldo",
				description: "Lo que entra",
				type: "income",
				sortOrder: 3,
				countsInTotal: false,
				recurringByDefault: true,
				shareType: "fixed",
				shareValue: 150_000,
				defaultContactId: null
			});
			const [stored] = await sectionsOf(periodId);
			expect(stored).toMatchObject({
				countsInTotal: false,
				recurringByDefault: true,
				shareType: "fixed",
				sortOrder: 3
			});
			expect(String(stored.shareValue)).toBe("150000");
		});
	});

	describe("position in the month", () => {
		async function postedSortOrder(
			authorization: string,
			overrides: Record<string, unknown> = {}
		): Promise<number> {
			const response = await postSection(
				authorization,
				validBody(overrides)
			);
			expect(response.status).toBe(201);

			return (response.body as SectionBody).sortOrder;
		}

		it("puts the sections without sortOrder one after another, starting at zero", async () => {
			const { authorization } = await setupMonth();

			for (const name of ["Sueldo", "Hogar", "Ahorro"])
				await postedSortOrder(authorization, { name });

			const listed = await getSections(authorization);
			expect(
				(listed.body as SectionBody[]).map(({ name, sortOrder }) => [
					name,
					sortOrder
				])
			).toEqual([
				["Sueldo", 0],
				["Hogar", 1],
				["Ahorro", 2]
			]);
		});

		it("counts only the sections of its month", async () => {
			const { user, authorization, periodId } = await setupMonth();
			const other = await createPeriod(user.id, YEAR, MONTH + 1);
			await createSection(periodId, { sortOrder: 5 });
			await createSection(periodId, { sortOrder: 2 });
			await createSection(other.id, { sortOrder: 90 });

			await expect(postedSortOrder(authorization)).resolves.toBe(6);
		});

		it("keeps a given sortOrder", async () => {
			const { authorization, periodId } = await setupMonth();
			await createSection(periodId, { sortOrder: 5 });

			await expect(
				postedSortOrder(authorization, { sortOrder: 0 })
			).resolves.toBe(0);
		});

		it("stays at the largest sortOrder when the month already reached it", async () => {
			const { authorization, periodId } = await setupMonth();
			await createSection(periodId, { sortOrder: MAX_INT });

			await expect(postedSortOrder(authorization)).resolves.toBe(MAX_INT);
		});
	});

	describe("code", () => {
		it("builds the slug from a name with accents, uppercase and symbols", async () => {
			const { authorization } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody({ name: "  Créditos & Deudas!! " })
			);

			expect(response.status).toBe(201);
			expect(response.body).toMatchObject({
				code: "creditos-deudas",
				name: "Créditos & Deudas!!"
			});
		});

		it("suffixes -2 and -3 for the same name in the same month", async () => {
			const { authorization } = await setupMonth();

			const codes = [
				await createdCode(authorization, validBody()),
				await createdCode(authorization, validBody()),
				await createdCode(authorization, validBody())
			];

			expect(codes).toEqual([
				"egresos-hogar",
				"egresos-hogar-2",
				"egresos-hogar-3"
			]);
		});

		it("connects with the code of a previous month that the current month lacks", async () => {
			const { user, authorization } = await setupMonth();
			const previous = await createPeriod(user.id, YEAR, MONTH - 1);
			await createSection(previous.id, { code: "egresos-hogar" });

			const code = await createdCode(authorization, validBody());

			expect(code).toBe("egresos-hogar");
		});

		it("connects with a code that only exists in a later month", async () => {
			const { user, authorization } = await setupMonth();
			const later = await createPeriod(user.id, YEAR, MONTH + 1);
			await createSection(later.id, { code: "egresos-hogar" });

			const code = await createdCode(authorization, validBody());

			expect(code).toBe("egresos-hogar");
		});

		it("does not connect with a code the current month already has", async () => {
			const { user, authorization, periodId } = await setupMonth();
			const previous = await createPeriod(user.id, YEAR, MONTH - 1);
			await createSection(previous.id, { code: "egresos-hogar" });
			await createSection(periodId, { code: "egresos-hogar" });

			const code = await createdCode(authorization, validBody());

			expect(code).toBe("egresos-hogar-2");
		});

		it("takes the first code free in every month of the user with connect false", async () => {
			const { user, authorization } = await setupMonth();
			const previous = await createPeriod(user.id, YEAR, MONTH - 1);
			const next = await createPeriod(user.id, YEAR, MONTH + 1);
			await createSection(previous.id, { code: "egresos-hogar" });
			await createSection(next.id, { code: "egresos-hogar-2" });

			const code = await createdCode(
				authorization,
				validBody({ connect: false })
			);

			expect(code).toBe("egresos-hogar-3");
		});

		it("keeps the plain code with connect false when no month uses it", async () => {
			const { authorization } = await setupMonth();

			const code = await createdCode(
				authorization,
				validBody({ connect: false })
			);

			expect(code).toBe("egresos-hogar");
		});

		it("connects with connect true like with no connect", async () => {
			const { user, authorization } = await setupMonth();
			const previous = await createPeriod(user.id, YEAR, MONTH - 1);
			await createSection(previous.id, { code: "egresos-hogar" });

			const code = await createdCode(
				authorization,
				validBody({ connect: true })
			);

			expect(code).toBe("egresos-hogar");
		});

		it("uses a valid explicit code as it is", async () => {
			const { authorization, periodId } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody({ code: "mi-codigo-2" })
			);

			expect(response.status).toBe(201);
			expect((response.body as SectionBody).code).toBe("mi-codigo-2");
			expect((await sectionsOf(periodId))[0].code).toBe("mi-codigo-2");
		});

		it("allows the same explicit code in another month", async () => {
			const { user, authorization } = await setupMonth();
			const previous = await createPeriod(user.id, YEAR, MONTH - 1);
			await createSection(previous.id, { code: "mi-codigo" });

			const response = await postSection(
				authorization,
				validBody({ code: "mi-codigo" })
			);

			expect(response.status).toBe(201);
		});

		it("answers 409 for an explicit code repeated in the month and keeps one row", async () => {
			const { authorization, periodId } = await setupMonth();
			await postSection(authorization, validBody({ code: "mi-codigo" }));

			const response = await postSection(
				authorization,
				validBody({ name: "Otro", code: "mi-codigo" })
			);

			expectError(response, 409, "SECTION_CODE_ALREADY_IN_USE");
			expect(await sectionsOf(periodId)).toHaveLength(1);
		});

		it.each(INVALID_CODES)(
			"answers 422 for the explicit code %p",
			async code => {
				const { authorization, periodId } = await setupMonth();

				const response = await postSection(
					authorization,
					validBody({ code })
				);

				expectValidationError(response, ["code"]);
				expect(await sectionsOf(periodId)).toHaveLength(0);
			}
		);

		it("ignores the codes of other users", async () => {
			const { authorization } = await setupMonth();
			const { user: other } = await createUserWithSession();
			const otherPeriod = await createPeriod(other.id, YEAR, MONTH);
			await createSection(otherPeriod.id, { code: "egresos-hogar" });
			await createSection(otherPeriod.id, { code: "egresos-hogar-2" });

			const connected = await createdCode(authorization, validBody());
			const disconnected = await createdCode(
				authorization,
				validBody({ connect: false })
			);

			expect(connected).toBe("egresos-hogar");
			expect(disconnected).toBe("egresos-hogar-2");
		});

		it("allows an explicit code that another user already uses", async () => {
			const { authorization } = await setupMonth();
			const { user: other } = await createUserWithSession();
			const otherPeriod = await createPeriod(other.id, YEAR, MONTH);
			await createSection(otherPeriod.id, { code: "mi-codigo" });

			const response = await postSection(
				authorization,
				validBody({ code: "mi-codigo" })
			);

			expect(response.status).toBe(201);
		});
	});

	describe("share", () => {
		it.each([0, 50, 100])("accepts %p percent", async shareValue => {
			const { authorization } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody({ shareType: "percent", shareValue })
			);

			expect(response.status).toBe(201);
			expect(response.body).toMatchObject({
				shareType: "percent",
				shareValue
			});
		});

		it("answers 422 for 101 percent", async () => {
			const { authorization, periodId } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody({ shareType: "percent", shareValue: 101 })
			);

			expect(response.status).toBe(422);
			expect(await sectionsOf(periodId)).toHaveLength(0);
		});

		it("answers 422 for a shareValue above 100 without shareType, since it defaults to percent", async () => {
			const { authorization } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody({ shareValue: 150 })
			);

			expectError(response, 422, "INVALID_SHARE");
		});

		it.each([0, 150_000, 1_000_000_000, 2_000_000_000])(
			"accepts the fixed amount %p",
			async shareValue => {
				const { authorization, periodId } = await setupMonth();

				const response = await postSection(
					authorization,
					validBody({ shareType: "fixed", shareValue })
				);

				expect(response.status).toBe(201);
				expect(response.body).toMatchObject({
					shareType: "fixed",
					shareValue
				});
				expect(String((await sectionsOf(periodId))[0].shareValue)).toBe(
					String(shareValue)
				);
			}
		);

		it.each(["percent", "fixed"])(
			"answers 422 for a negative %s share",
			async shareType => {
				const { authorization } = await setupMonth();

				const response = await postSection(
					authorization,
					validBody({ shareType, shareValue: -1 })
				);

				expectValidationError(response, ["shareValue"]);
			}
		);
	});

	describe("limits", () => {
		it.each([2_147_483_648, 1e20, MAX_INT + 1])(
			"answers 422 and never 500 for the sortOrder %p",
			async sortOrder => {
				const { authorization, periodId } = await setupMonth();

				const response = await postSection(
					authorization,
					validBody({ sortOrder })
				);

				expectValidationError(response, ["sortOrder"]);
				expect(await sectionsOf(periodId)).toHaveLength(0);
			}
		);

		it("accepts the largest integer sortOrder", async () => {
			const { authorization } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody({ sortOrder: MAX_INT })
			);

			expect(response.status).toBe(201);
			expect((response.body as SectionBody).sortOrder).toBe(MAX_INT);
		});

		it("accepts a fixed shareValue of 2147483648", async () => {
			const { authorization } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody({ shareType: "fixed", shareValue: 2_147_483_648 })
			);

			expect(response.status).toBe(201);
			expect((response.body as SectionBody).shareValue).toBe(
				2_147_483_648
			);
		});

		it("accepts a fixed shareValue of MAX_SAFE_INTEGER", async () => {
			const { authorization } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody({
					shareType: "fixed",
					shareValue: Number.MAX_SAFE_INTEGER
				})
			);

			expect(response.status).toBe(201);
		});

		it.each([
			["fixed", Number.MAX_SAFE_INTEGER + 1],
			["fixed", 1e20],
			["percent", 1e20]
		])(
			"answers 422 and never 500 for the %s shareValue %p",
			async (shareType, shareValue) => {
				const { authorization, periodId } = await setupMonth();

				const response = await postSection(
					authorization,
					validBody({ shareType, shareValue })
				);

				expectValidationError(response, ["shareValue"]);
				expect(await sectionsOf(periodId)).toHaveLength(0);
			}
		);

		it("accepts a name of 80 characters and rejects one of 81", async () => {
			const { authorization, periodId } = await setupMonth();

			const accepted = await postSection(
				authorization,
				validBody({ name: "a".repeat(MAX_NAME_LENGTH) })
			);
			const rejected = await postSection(
				authorization,
				validBody({ name: "a".repeat(MAX_NAME_LENGTH + 1) })
			);

			expect(accepted.status).toBe(201);
			expect(accepted.body).toMatchObject({
				name: "a".repeat(MAX_NAME_LENGTH)
			});
			expectValidationError(rejected, ["name"]);
			expect(await sectionsOf(periodId)).toHaveLength(1);
		});

		it("measures the 80 characters of the name after trimming", async () => {
			const { authorization } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody({ name: `  ${"a".repeat(MAX_NAME_LENGTH)}  ` })
			);

			expect(response.status).toBe(201);
		});

		it("accepts a description of 500 characters and rejects one of 501", async () => {
			const { authorization, periodId } = await setupMonth();

			const accepted = await postSection(
				authorization,
				validBody({ description: "d".repeat(MAX_DESCRIPTION_LENGTH) })
			);
			const rejected = await postSection(
				authorization,
				validBody({
					name: "Otra",
					description: "d".repeat(MAX_DESCRIPTION_LENGTH + 1)
				})
			);

			expect(accepted.status).toBe(201);
			expectValidationError(rejected, ["description"]);
			expect(await sectionsOf(periodId)).toHaveLength(1);
		});
	});

	describe("invalid bodies", () => {
		const cases = Object.entries(CONTRACT_INVALID_VALUES).flatMap(
			([field, values]) =>
				values.map(value => [field, value] as [string, unknown])
		);

		it.each(cases)("answers 422 for %s = %j", async (field, value) => {
			const { authorization, periodId } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody({ [field]: value })
			);

			expectValidationError(response, [field]);
			expect(await sectionsOf(periodId)).toHaveLength(0);
		});

		it("answers 422 for an empty object, naming name and type", async () => {
			const { authorization } = await setupMonth();

			const response = await postSection(authorization, {});

			expectValidationError(response, ["name", "type"]);
		});

		it("answers 415 for a plain text body", async () => {
			const { authorization } = await setupMonth();

			const response = await api()
				.post(sectionsPath(YEAR, MONTH))
				.set("Authorization", authorization)
				.set("Content-Type", "text/plain")
				.send("name=Hogar&type=expense");

			expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
		});

		it("answers 400 for a body that is not valid JSON", async () => {
			const { authorization, periodId } = await setupMonth();

			const response = await api()
				.post(sectionsPath(YEAR, MONTH))
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("{name: 'Hogar', type:");

			expectError(response, 400, "BAD_REQUEST");
			expect(await sectionsOf(periodId)).toHaveLength(0);
		});

		it.each(["periodId", "id", "createdAt", "unknown"])(
			"answers 422 for the extra field %s",
			async field => {
				const { authorization, periodId } = await setupMonth();

				const response = await postSection(
					authorization,
					validBody({ [field]: UNKNOWN_ID })
				);

				expectUnknownFields(response, [field]);
				expect(await sectionsOf(periodId)).toHaveLength(0);
			}
		);
	});

	describe("month and ownership", () => {
		it("answers 404 when the month does not exist and creates nothing", async () => {
			const { authorization, periodId } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody(),
				YEAR,
				MONTH + 1
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
			expect(await sectionsOf(periodId)).toHaveLength(0);
		});

		it("answers 404 for the month of another user and creates nothing", async () => {
			const { authorization } = await createUserWithSession();
			const { periodId } = await setupMonth();

			const response = await postSection(authorization, validBody());

			expectError(response, 404, "PERIOD_NOT_FOUND");
			expect(await sectionsOf(periodId)).toHaveLength(0);
		});

		it.each(INVALID_MONTHS)("answers 400 for the month %p", async month => {
			const { authorization } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody(),
				YEAR,
				month
			);

			expectError(response, 400);
		});

		it.each(INVALID_YEARS)("answers 400 for the year %p", async year => {
			const { authorization } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody(),
				year,
				MONTH
			);

			expectError(response, 400);
		});

		it("answers 404 to an admin for the month of another user and creates nothing", async () => {
			const { periodId } = await setupMonth();
			const { authorization } = await createUserWithSession({
				isAdmin: true
			});

			const response = await postSection(authorization, validBody());

			expectError(response, 404, "PERIOD_NOT_FOUND");
			expect(await sectionsOf(periodId)).toHaveLength(0);
		});
	});
});

describe("POST /v1/periods/:year/:month/sections with unexpected input", () => {
	describe("text as people write it", () => {
		it("accepts description null as no description", async () => {
			const { authorization } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody({ description: null })
			);

			expect(response.status).toBe(201);
			expect((response.body as SectionBody).description).toBeNull();
		});

		it("trims the name and the description", async () => {
			const { authorization, periodId } = await setupMonth();

			const response = await postSection(authorization, {
				name: "   Egresos Hogar \t",
				type: "expense",
				description: "  casa  "
			});

			expect(response.status).toBe(201);
			expect(response.body).toMatchObject({
				name: "Egresos Hogar",
				description: "casa"
			});
			const [stored] = await sectionsOf(periodId);
			expect(stored.name).toBe("Egresos Hogar");
			expect(stored.description).toBe("casa");
		});

		it("stores SQL and HTML text literally", async () => {
			const { authorization, periodId } = await setupMonth();
			const sqlName = "Robert'); DROP TABLE sections;--";
			const htmlName = "<script>alert(1)</script>";

			const sql = await postSection(
				authorization,
				validBody({ name: sqlName, description: "' OR 1=1 --" })
			);
			const html = await postSection(
				authorization,
				validBody({ name: htmlName, description: "<b>negrita</b>" })
			);

			expect(sql.status).toBe(201);
			expect(html.status).toBe(201);
			expect(sql.body).toMatchObject({
				name: sqlName,
				description: "' OR 1=1 --"
			});
			expect(html.body).toMatchObject({
				name: htmlName,
				description: "<b>negrita</b>"
			});
			const stored = await sectionsOf(periodId);
			expect(stored.map(({ name }) => name).sort()).toEqual(
				[htmlName, sqlName].sort()
			);
			expect(
				stored.every(({ code }) => SECTION_CODE_PATTERN.test(code))
			).toBe(true);
		});

		it("gives different codes to names that only differ in accents or case in the same month", async () => {
			const { authorization, periodId } = await setupMonth();
			const names = ["Hogar", "HOGAR", "Hógar", "hogar"];

			const codes: string[] = [];
			for (const name of names)
				codes.push(
					await createdCode(authorization, validBody({ name }))
				);

			expect(codes).toEqual(["hogar", "hogar-2", "hogar-3", "hogar-4"]);
			const stored = await sectionsOf(periodId);
			expect(stored.map(({ name }) => name).sort()).toEqual(
				[...names].sort()
			);
		});

		it("connects 'HÓGAR' with the 'Hogar' of a previous month", async () => {
			const { user, authorization } = await setupMonth();
			const previous = await createPeriod(user.id, YEAR, MONTH - 1);
			await createSection(previous.id, { code: "hogar", name: "Hogar" });

			const response = await postSection(
				authorization,
				validBody({ name: "HÓGAR" })
			);

			expect(response.status).toBe(201);
			expect(response.body).toMatchObject({
				code: "hogar",
				name: "HÓGAR"
			});
		});

		it("does not connect 'HOGAR' with the 'Hogar' of another month when connect is false", async () => {
			const { user, authorization } = await setupMonth();
			const previous = await createPeriod(user.id, YEAR, MONTH - 1);
			await createSection(previous.id, { code: "hogar", name: "Hogar" });

			const code = await createdCode(
				authorization,
				validBody({ name: "HOGAR", connect: false })
			);

			expect(code).toBe("hogar-2");
		});

		it.each([
			["double spaces", "Egresos   Hogar"],
			["a line break", "Egresos\nHogar"],
			["a tab", "Egresos\tHogar"],
			["a carriage return and a line break", "Egresos\r\nHogar"]
		])(
			"keeps a name with %s inside and builds the same code",
			async (_, name) => {
				const { authorization, periodId } = await setupMonth();

				const response = await postSection(
					authorization,
					validBody({ name })
				);

				expect(response.status).toBe(201);
				expect(response.body).toMatchObject({
					code: "egresos-hogar",
					name
				});
				expect((await sectionsOf(periodId))[0].name).toBe(name);
			}
		);

		it.each([
			["Año Nuevo", "ano-nuevo"],
			["Ñandú", "nandu"],
			["Pingüino", "pinguino"],
			["Hogar 🏠 Casa", "hogar-casa"],
			["2026", "2026"],
			["Cuota 3/12", "cuota-3-12"],
			["Ahorro 💰💰 Ñuñoa", "ahorro-nunoa"]
		])("builds the code of %p as %p", async (name, code) => {
			const { authorization } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody({ name })
			);

			expect(response.status).toBe(201);
			expect(response.body).toMatchObject({ code, name });
		});

		it("counts characters and not bytes: accepts 80 ñ and rejects 81", async () => {
			const { authorization, periodId } = await setupMonth();

			const accepted = await postSection(
				authorization,
				validBody({ name: "ñ".repeat(MAX_NAME_LENGTH) })
			);
			const rejected = await postSection(
				authorization,
				validBody({ name: "ñ".repeat(MAX_NAME_LENGTH + 1) })
			);

			expect(accepted.status).toBe(201);
			expect(accepted.body).toMatchObject({
				name: "ñ".repeat(MAX_NAME_LENGTH),
				code: "n".repeat(MAX_NAME_LENGTH)
			});
			expectValidationError(rejected, ["name"]);
			expect(await sectionsOf(periodId)).toHaveLength(1);
		});

		it("counts each emoji as one character: accepts 80 and rejects 81", async () => {
			const { authorization, periodId } = await setupMonth();
			const atLimit = `a${"😀".repeat(MAX_NAME_LENGTH - 1)}`;

			const accepted = await postSection(
				authorization,
				validBody({ name: atLimit })
			);
			const rejected = await postSection(
				authorization,
				validBody({ name: `${atLimit}😀` })
			);

			expect(accepted.status).toBe(201);
			expect(accepted.body).toMatchObject({ name: atLimit, code: "a" });
			expectValidationError(rejected, ["name"]);
			expect(await sectionsOf(periodId)).toHaveLength(1);
		});

		it("accepts an explicit code of 80 characters and rejects one of 81", async () => {
			const { authorization, periodId } = await setupMonth();

			const accepted = await postSection(
				authorization,
				validBody({ code: "a".repeat(MAX_CODE_LENGTH) })
			);
			const rejected = await postSection(
				authorization,
				validBody({ code: "b".repeat(MAX_CODE_LENGTH + 1) })
			);

			expect(accepted.status).toBe(201);
			expectValidationError(rejected, ["code"]);
			expect(
				(await sectionsOf(periodId)).map(({ code }) => code)
			).toEqual(["a".repeat(MAX_CODE_LENGTH)]);
		});

		it("builds the code from the name when the code is null", async () => {
			const { authorization } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody({ code: null })
			);

			expect(response.status).toBe(201);
			expect((response.body as SectionBody).code).toBe("egresos-hogar");
		});

		it("connects as without connect when connect is null", async () => {
			const { user, authorization } = await setupMonth();
			const previous = await createPeriod(user.id, YEAR, MONTH - 1);
			await createSection(previous.id, { code: "egresos-hogar" });

			const code = await createdCode(
				authorization,
				validBody({ connect: null })
			);

			expect(code).toBe("egresos-hogar");
		});
	});

	describe("names in other alphabets and with emojis", () => {
		it.each(["Привет", "日本語", "مرحبا", "Ελληνικά", "한국어"])(
			"creates a section named %p with a valid non empty code",
			async name => {
				const { authorization, periodId } = await setupMonth();

				const response = await postSection(
					authorization,
					validBody({ name })
				);

				expect(response.status).toBe(201);
				const { code } = response.body as SectionBody;
				expect(code).not.toBe("");
				expect(code).toMatch(SECTION_CODE_PATTERN);
				expect(response.body).toMatchObject({ name });
				expect((await sectionsOf(periodId))[0].code).toBe(code);
			}
		);

		it("creates two sections with names in other alphabets with different valid codes", async () => {
			const { authorization } = await setupMonth();

			const first = await createdCode(
				authorization,
				validBody({ name: "Привет" })
			);
			const second = await createdCode(
				authorization,
				validBody({ name: "Привет" })
			);

			expect(first).toMatch(SECTION_CODE_PATTERN);
			expect(second).toMatch(SECTION_CODE_PATTERN);
			expect(second).not.toBe(first);
		});

		it("drops the emoji from the code of '🏠 Hogar'", async () => {
			const { authorization } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody({ name: "🏠 Hogar" })
			);

			expect(response.status).toBe(201);
			expect(response.body).toMatchObject({
				code: "hogar",
				name: "🏠 Hogar"
			});
		});

		it.each(["!!!", "🏠", "🏠🏠🏠", "---", "   ", "¡¿?!"])(
			"answers 422 for the name %p without letters or digits",
			async name => {
				const { authorization, periodId } = await setupMonth();

				const response = await postSection(
					authorization,
					validBody({ name })
				);

				expectValidationError(response, ["name"]);
				expect(await sectionsOf(periodId)).toHaveLength(0);
			}
		);
	});

	describe("repeated and parallel requests", () => {
		it("accepts the same body twice sent as a double click, with different codes", async () => {
			const { authorization, periodId } = await setupMonth();

			const first = await postSection(authorization, validBody());
			const second = await postSection(authorization, validBody());

			expect(first.status).toBe(201);
			expect(second.status).toBe(201);
			expect((await sectionsOf(periodId)).map(s => s.code)).toEqual([
				"egresos-hogar",
				"egresos-hogar-2"
			]);
		});

		it("never answers 500 when 'Hogar', 'HOGAR' and 'Hógar' arrive at once", async () => {
			const { authorization, periodId } = await setupMonth();

			const responses = await Promise.all(
				["Hogar", "HOGAR", "Hógar"].map(name =>
					postSection(authorization, validBody({ name }))
				)
			);

			const statuses = responses.map(({ status }) => status);
			expect(statuses.every(status => [201, 409].includes(status))).toBe(
				true
			);
			expect(statuses).toContain(201);
			const stored = await sectionsOf(periodId);
			expect(stored).toHaveLength(
				statuses.filter(status => status === 201).length
			);
			const codes = stored.map(({ code }) => code);
			expect(new Set(codes).size).toBe(codes.length);
			for (const code of codes) expect(code).toMatch(/^hogar(-\d+)?$/);
		});

		it("never answers 500 for two parallel posts with connect false", async () => {
			const { authorization, periodId } = await setupMonth();
			const body = validBody({ connect: false });

			const responses = await Promise.all([
				postSection(authorization, body),
				postSection(authorization, body)
			]);

			const statuses = responses.map(({ status }) => status);
			expect(statuses.every(status => [201, 409].includes(status))).toBe(
				true
			);
			expect(statuses).toContain(201);
			const stored = await sectionsOf(periodId);
			expect(stored).toHaveLength(
				statuses.filter(status => status === 201).length
			);
			expect(new Set(stored.map(({ code }) => code)).size).toBe(
				stored.length
			);
		});

		it("never answers 500 for two parallel posts with the same name", async () => {
			const { authorization, periodId } = await setupMonth();

			const responses = await Promise.all([
				postSection(authorization, validBody()),
				postSection(authorization, validBody())
			]);

			const statuses = responses.map(({ status }) => status);
			expect(statuses).not.toContain(500);
			expect(statuses.every(status => [201, 409].includes(status))).toBe(
				true
			);
			expect(statuses).toContain(201);
			const stored = await sectionsOf(periodId);
			expect(stored).toHaveLength(
				statuses.filter(status => status === 201).length
			);
			expect(new Set(stored.map(({ code }) => code)).size).toBe(
				stored.length
			);
		});

		it("answers one 201 and one 409 for two parallel posts with the same explicit code", async () => {
			const { authorization, periodId } = await setupMonth();
			const body = validBody({ code: "mi-codigo" });

			const responses = await Promise.all([
				postSection(authorization, body),
				postSection(authorization, body)
			]);

			expect(responses.map(({ status }) => status).sort()).toEqual([
				201, 409
			]);
			expect(await sectionsOf(periodId)).toHaveLength(1);
		});

		it("never answers 500 for five parallel posts with the same name", async () => {
			const { authorization, periodId } = await setupMonth();

			const responses = await Promise.all(
				Array.from({ length: 5 }, () =>
					postSection(authorization, validBody())
				)
			);

			const statuses = responses.map(({ status }) => status);
			expect(statuses).not.toContain(500);
			const stored = await sectionsOf(periodId);
			expect(stored).toHaveLength(
				statuses.filter(status => status === 201).length
			);
			expect(new Set(stored.map(({ code }) => code)).size).toBe(
				stored.length
			);
		});
	});

	describe("wrong types and shapes", () => {
		const wrongShapes = Object.entries(WRONG_SHAPE_VALUES).flatMap(
			([field, values]) =>
				values.map(value => [field, value] as [string, unknown])
		);

		it.each(wrongShapes)(
			"answers 422 for %s = %j",
			async (field, value) => {
				const { authorization, periodId } = await setupMonth();

				const response = await postSection(
					authorization,
					validBody({ [field]: value })
				);

				expectValidationError(response, [field]);
				expect(await sectionsOf(periodId)).toHaveLength(0);
			}
		);

		it("answers 400 for a JSON null body and stores nothing", async () => {
			const { authorization, periodId } = await setupMonth();

			const response = await api()
				.post(sectionsPath(YEAR, MONTH))
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("null");

			expectError(response, 400, "BAD_REQUEST");
			expect(await sectionsOf(periodId)).toHaveLength(0);
		});

		it("answers 413 for a body over the size limit and stores nothing", async () => {
			const { authorization, periodId } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody({ description: "d".repeat(200_000) })
			);

			expectError(response, 413, "PAYLOAD_TOO_LARGE");
			expect(await sectionsOf(periodId)).toHaveLength(0);
		});

		it("answers 422 when the request has no body", async () => {
			const { authorization } = await setupMonth();

			const response = await api()
				.post(sectionsPath(YEAR, MONTH))
				.set("Authorization", authorization);

			expectError(response, 422, "VALIDATION_FAILED");
		});

		it("answers 422 for a JSON array instead of an object", async () => {
			const { authorization } = await setupMonth();

			const response = await postSection(authorization, [validBody()]);

			expectError(response, 422, "VALIDATION_FAILED");
		});
	});

	describe("a month deleted meanwhile", () => {
		it("answers 404 for a month another tab just deleted and stores nothing", async () => {
			const { authorization } = await setupMonth();
			await deletePeriod(authorization);

			const response = await postSection(authorization, validBody());

			expectError(response, 404, "PERIOD_NOT_FOUND");
			expect(await countOf(Section)).toBe(0);
		});

		it("answers 404 and never 500 when the month is deleted while the section is being created", async () => {
			const { authorization, periodId } = await setupMonth();

			const response = await commitWhileRequestWaits(
				async runner => {
					await runner.query("DELETE FROM periods WHERE id = $1", [
						periodId
					]);
				},
				() => postSection(authorization, validBody()),
				'%FROM "periods"%FOR SHARE%'
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
			expect(await countOf(Section)).toBe(0);
		});
	});

	describe("manipulated urls", () => {
		it("creates the section with a trailing slash", async () => {
			const { authorization, periodId } = await setupMonth();

			const response = await api()
				.post(`${sectionsPath(YEAR, MONTH)}/`)
				.set("Authorization", authorization)
				.send(validBody());

			expect(response.status).toBe(201);
			expect(await sectionsOf(periodId)).toHaveLength(1);
		});

		it("creates the section in the month written with leading zeros", async () => {
			const { authorization, periodId } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody(),
				"02026",
				"09"
			);

			expect(response.status).toBe(201);
			expect(await sectionsOf(periodId)).toHaveLength(1);
		});

		it.each([
			["the month 00", "00", "INVALID_PERIOD"],
			["the month 9.0", "9.0", "BAD_REQUEST"],
			["a month with a plus sign", "+9", "BAD_REQUEST"],
			["a month in Arabic-Indic digits", "%D9%A9", "BAD_REQUEST"]
		])("answers 400 for %s and stores nothing", async (_, month, code) => {
			const { authorization, periodId } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody(),
				YEAR,
				month
			);

			expectError(response, 400, code);
			expect(await sectionsOf(periodId)).toHaveLength(0);
		});

		it("answers 400 for the id of the period in place of the year and stores nothing", async () => {
			const { authorization, periodId } = await setupMonth();

			const response = await postSection(
				authorization,
				validBody(),
				periodId,
				MONTH
			);

			expectError(response, 400, "BAD_REQUEST");
			expect(await sectionsOf(periodId)).toHaveLength(0);
		});

		it("ignores a periodId in the query string and creates the section in the own month", async () => {
			const { authorization, periodId } = await setupMonth();
			const { user: other } = await createUserWithSession();
			const otherPeriod = await createPeriod(other.id, YEAR, MONTH);

			const response = await api()
				.post(sectionsPath(YEAR, MONTH))
				.query({ periodId: otherPeriod.id })
				.set("Authorization", authorization)
				.send(validBody());

			expect(response.status).toBe(201);
			expect(await sectionsOf(periodId)).toHaveLength(1);
			expect(await sectionsOf(otherPeriod.id)).toHaveLength(0);
		});
	});

	describe("sessions that changed meanwhile", () => {
		it("rejects the token of a user deactivated meanwhile and stores nothing", async () => {
			const { user, authorization, periodId } = await setupMonth();
			await usersRepository().softDelete(user.id);

			const response = await postSection(authorization, validBody());

			expectError(response, 401, "UNAUTHORIZED");
			expect(await sectionsOf(periodId)).toHaveLength(0);
		});

		it("creates the section after the admin role is removed meanwhile", async () => {
			const { user, authorization, periodId } = await setupAdminMonth();
			await usersRepository().update(user.id, { isAdmin: false });

			const response = await postSection(authorization, validBody());

			expect(response.status).toBe(201);
			expect(await sectionsOf(periodId)).toHaveLength(1);
		});

		it("creates the section with the same token after the password is reset meanwhile", async () => {
			const { user, authorization, periodId } = await setupMonth();
			await resetPasswordOf(user.id);

			const response = await postSection(authorization, validBody());

			expect(response.status).toBe(201);
			expect(await sectionsOf(periodId)).toHaveLength(1);
		});
	});
});

describe("PATCH /v1/periods/:year/:month/sections/:id", () => {
	describe("editing", () => {
		it.each([
			["name", "Egresos del Hogar"],
			["description", "Otra descripción"],
			["sortOrder", 7],
			["countsInTotal", false],
			["recurringByDefault", true],
			["shareType", "fixed"],
			["shareValue", 50]
		])("edits %s", async (field, value) => {
			const { authorization, section, periodId } = await setupSection();

			const response = await patchSection(authorization, section.id, {
				[field]: value
			});

			expect(response.status).toBe(200);
			expect(keysOf(response.body)).toEqual(SECTION_RESPONSE_KEYS);
			expect(response.body).toEqual({
				id: section.id,
				code: "egresos-hogar",
				name: "Egresos Hogar",
				description: "Gastos fijos",
				type: "expense",
				sortOrder: 1,
				countsInTotal: true,
				recurringByDefault: false,
				shareType: "percent",
				shareValue: 100,
				defaultContactId: null,
				[field]: value
			});
			const [stored] = await sectionsOf(periodId);
			expect(stored[field as keyof Section]).toEqual(value);
		});

		it("edits every allowed field at once", async () => {
			const { authorization, section } = await setupSection();

			const response = await patchSection(authorization, section.id, {
				name: "  Egresos del Hogar  ",
				description: "  Gastos fijos y cuentas  ",
				sortOrder: 2,
				countsInTotal: false,
				recurringByDefault: true,
				shareType: "fixed",
				shareValue: 150_000
			});

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				id: section.id,
				code: "egresos-hogar",
				name: "Egresos del Hogar",
				description: "Gastos fijos y cuentas",
				type: "expense",
				sortOrder: 2,
				countsInTotal: false,
				recurringByDefault: true,
				shareType: "fixed",
				shareValue: 150_000,
				defaultContactId: null
			});
		});

		it("keeps the code when the section is renamed", async () => {
			const { authorization, section, periodId } = await setupSection();

			const response = await patchSection(authorization, section.id, {
				name: "Nombre totalmente distinto"
			});

			expect(response.status).toBe(200);
			expect((response.body as SectionBody).code).toBe("egresos-hogar");
			expect((await sectionsOf(periodId))[0].code).toBe("egresos-hogar");
		});

		it("answers 200 with no changes for an empty body", async () => {
			const { authorization, section, periodId } = await setupSection();
			const before = await sectionsOf(periodId);

			const response = await patchSection(authorization, section.id, {});

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				id: section.id,
				code: "egresos-hogar",
				name: "Egresos Hogar",
				description: "Gastos fijos",
				type: "expense",
				sortOrder: 1,
				countsInTotal: true,
				recurringByDefault: false,
				shareType: "percent",
				shareValue: 100,
				defaultContactId: null
			});
			expect(await sectionsOf(periodId)).toEqual(before);
		});

		it("clears the description with null", async () => {
			const { authorization, section, periodId } = await setupSection();

			const response = await patchSection(authorization, section.id, {
				description: null
			});

			expect(response.status).toBe(200);
			expect((response.body as SectionBody).description).toBeNull();
			expect((await sectionsOf(periodId))[0].description).toBeNull();
		});

		it("accepts percent 0 and 100 and fixed amounts", async () => {
			const { authorization, section } = await setupSection();

			const zero = await patchSection(authorization, section.id, {
				shareValue: 0
			});
			const fixed = await patchSection(authorization, section.id, {
				shareType: "fixed",
				shareValue: 2_000_000_000
			});

			expect(zero.body).toMatchObject({ shareValue: 0 });
			expect(fixed.body).toMatchObject({
				shareType: "fixed",
				shareValue: 2_000_000_000
			});
		});
	});

	describe("invalid bodies", () => {
		it.each(FORBIDDEN_PATCH_FIELDS)(
			"answers 422 when %s is sent",
			async (field, value) => {
				const { authorization, section, periodId } =
					await setupSection();

				const response = await patchSection(authorization, section.id, {
					name: "Cambio",
					[field]: value
				});

				expectUnknownFields(response, [field]);
				expect((await sectionsOf(periodId))[0]).toMatchObject({
					name: "Egresos Hogar",
					code: "egresos-hogar",
					type: "expense"
				});
			}
		);

		const cases = Object.entries(CONTRACT_INVALID_VALUES)
			.filter(([field]) => !["code", "connect", "type"].includes(field))
			.flatMap(([field, values]) =>
				values
					.filter(
						value => !(field === "description" && value === null)
					)
					.map(value => [field, value] as [string, unknown])
			);

		it.each(cases)("answers 422 for %s = %j", async (field, value) => {
			const { authorization, section, periodId } = await setupSection();

			const response = await patchSection(authorization, section.id, {
				[field]: value
			});

			expectValidationError(response, [field]);
			expect((await sectionsOf(periodId))[0]).toMatchObject({
				name: "Egresos Hogar",
				sortOrder: 1,
				countsInTotal: true,
				shareType: "percent"
			});
		});

		it.each([
			["name", "a".repeat(MAX_NAME_LENGTH + 1)],
			["description", "d".repeat(MAX_DESCRIPTION_LENGTH + 1)],
			["sortOrder", 2_147_483_648],
			["shareValue", 1e20]
		])(
			"answers 422 and never 500 for %s over its limit",
			async (field, value) => {
				const { authorization, section } = await setupSection();

				const response = await patchSection(authorization, section.id, {
					[field]: value
				});

				expectValidationError(response, [field]);
			}
		);

		it("accepts name and description at their limits", async () => {
			const { authorization, section } = await setupSection();

			const response = await patchSection(authorization, section.id, {
				name: "a".repeat(MAX_NAME_LENGTH),
				description: "d".repeat(MAX_DESCRIPTION_LENGTH)
			});

			expect(response.status).toBe(200);
		});

		it("answers 422 when switching to percent with a share of 150", async () => {
			const { authorization, section, periodId } = await setupSection();
			await patchSection(authorization, section.id, {
				shareType: "fixed",
				shareValue: 100
			});

			const response = await patchSection(authorization, section.id, {
				shareType: "percent",
				shareValue: 150
			});

			expectError(response, 422, "INVALID_SHARE");
			expect((await sectionsOf(periodId))[0]).toMatchObject({
				shareType: "fixed"
			});
		});

		it("answers 422 when switching to percent keeps a fixed amount above 100", async () => {
			const { authorization, section, periodId } = await setupSection();
			await patchSection(authorization, section.id, {
				shareType: "fixed",
				shareValue: 150_000
			});

			const response = await patchSection(authorization, section.id, {
				shareType: "percent"
			});

			expectError(response, 422, "INVALID_SHARE");
			expect((await sectionsOf(periodId))[0].shareType).toBe("fixed");
		});

		it("answers 422 when raising the percent share above 100", async () => {
			const { authorization, section } = await setupSection();

			const response = await patchSection(authorization, section.id, {
				shareValue: 101
			});

			expectError(response, 422, "INVALID_SHARE");
		});

		it("answers 400 for a body that is not valid JSON", async () => {
			const { authorization, section } = await setupSection();

			const response = await api()
				.patch(sectionPath(YEAR, MONTH, section.id))
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("{nope");

			expectError(response, 400, "BAD_REQUEST");
		});
	});

	describe("lookup", () => {
		it("answers 404 for a section of another month", async () => {
			const { user, authorization } = await setupSection();
			const otherPeriod = await createPeriod(user.id, YEAR, MONTH + 1);
			const otherSection = await createSection(otherPeriod.id, {
				name: "Otro mes"
			});

			const response = await patchSection(
				authorization,
				otherSection.id,
				{ name: "Cambio" }
			);

			expectError(response, 404, "SECTION_NOT_FOUND");
			expect((await sectionById(otherSection.id))?.name).toBe("Otro mes");
		});

		it("answers 404 for a section of another user, in the right month number", async () => {
			const { authorization } = await setupSection();
			const { user: other } = await createUserWithSession();
			const otherPeriod = await createPeriod(other.id, YEAR, MONTH);
			const otherSection = await createSection(otherPeriod.id, {
				name: "Ajena"
			});

			const response = await patchSection(
				authorization,
				otherSection.id,
				{ name: "Robada" }
			);

			expectError(response, 404, "SECTION_NOT_FOUND");
			expect((await sectionById(otherSection.id))?.name).toBe("Ajena");
		});

		it("answers 404 when the month belongs to another user", async () => {
			const { section } = await setupSection();
			const { authorization } = await createUserWithSession();

			const response = await patchSection(authorization, section.id, {
				name: "Robada"
			});

			expectError(response, 404, "PERIOD_NOT_FOUND");
			expect((await sectionById(section.id))?.name).toBe("Egresos Hogar");
		});

		it("answers 404 for an unknown UUID", async () => {
			const { authorization } = await setupSection();

			const response = await patchSection(authorization, UNKNOWN_ID, {
				name: "Nada"
			});

			expectError(response, 404, "SECTION_NOT_FOUND");
		});

		it("answers 404 when the month does not exist", async () => {
			const { authorization, section } = await setupSection();

			const response = await patchSection(
				authorization,
				section.id,
				{ name: "Nada" },
				YEAR,
				MONTH + 1
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
		});

		it.each(NOT_UUIDS)("answers 400 for the id %p", async id => {
			const { authorization } = await setupSection();

			const response = await patchSection(authorization, id, {
				name: "Nada"
			});

			expectError(response, 400, "BAD_REQUEST");
		});

		it.each(INVALID_MONTHS)("answers 400 for the month %p", async month => {
			const { authorization, section } = await setupSection();

			const response = await patchSection(
				authorization,
				section.id,
				{ name: "Nada" },
				YEAR,
				month
			);

			expectError(response, 400);
		});

		it("answers 404 to an admin for the section of another user", async () => {
			const { section } = await setupSection();
			const { authorization } = await createUserWithSession({
				isAdmin: true
			});

			const response = await patchSection(authorization, section.id, {
				name: "Robada"
			});

			expectError(response, 404, "PERIOD_NOT_FOUND");
			expect((await sectionById(section.id))?.name).toBe("Egresos Hogar");
		});
	});
});

describe("PATCH /v1/periods/:year/:month/sections/:id with unexpected input", () => {
	describe("text as people write it", () => {
		it("stores SQL and HTML text literally", async () => {
			const { authorization, section, periodId } = await setupSection();
			const name = "'; DELETE FROM sections;--";

			const response = await patchSection(authorization, section.id, {
				name,
				description: "<img src=x onerror=alert(1)>"
			});

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				name,
				description: "<img src=x onerror=alert(1)>"
			});
			expect(await sectionsOf(periodId)).toHaveLength(1);
		});

		it("renames a section to the name of another section of the month and keeps both codes", async () => {
			const { authorization, section, periodId } = await setupSection();
			const sibling = await createSection(periodId, {
				code: "sueldo",
				name: "Sueldo"
			});

			const response = await patchSection(authorization, section.id, {
				name: "Sueldo"
			});

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				code: "egresos-hogar",
				name: "Sueldo"
			});
			expect((await sectionById(sibling.id))?.code).toBe("sueldo");
		});

		it.each(["EGRESOS HOGAR", "Égresos Hógar", "egresos  hogar"])(
			"keeps the code when renamed to %p",
			async name => {
				const { authorization, section, periodId } =
					await setupSection();

				const response = await patchSection(authorization, section.id, {
					name
				});

				expect(response.status).toBe(200);
				expect(response.body).toMatchObject({
					code: "egresos-hogar",
					name
				});
				expect((await sectionsOf(periodId))[0]).toMatchObject({
					code: "egresos-hogar",
					name
				});
			}
		);

		it("stores a name with ñ, emojis and a line break as it is", async () => {
			const { authorization, section, periodId } = await setupSection();
			const name = "Año Nuevo 🎉\nÑuñoa";

			const response = await patchSection(authorization, section.id, {
				name
			});

			expect(response.status).toBe(200);
			expect((await sectionsOf(periodId))[0].name).toBe(name);
		});
	});

	describe("repeated and parallel requests", () => {
		it("accepts the same patch twice", async () => {
			const { authorization, section } = await setupSection();

			const first = await patchSection(authorization, section.id, {
				name: "Nuevo"
			});
			const second = await patchSection(authorization, section.id, {
				name: "Nuevo"
			});

			expect(first.status).toBe(200);
			expect(second.status).toBe(200);
			expect(second.body).toEqual(first.body);
		});

		it("accepts parallel patches without failing", async () => {
			const { authorization, section } = await setupSection();

			const responses = await Promise.all([
				patchSection(authorization, section.id, { sortOrder: 5 }),
				patchSection(authorization, section.id, { name: "Paralelo" })
			]);

			expect(responses.map(({ status }) => status)).toEqual([200, 200]);
		});

		it("keeps one of two parallel renames, whichever arrives last", async () => {
			const { authorization, section } = await setupSection();

			const responses = await Promise.all([
				patchSection(authorization, section.id, { name: "Primera" }),
				patchSection(authorization, section.id, { name: "Segunda" })
			]);

			expect(responses.map(({ status }) => status)).toEqual([200, 200]);
			expect(["Primera", "Segunda"]).toContain(
				(await sectionById(section.id))?.name
			);
		});
	});

	describe("wrong types and shapes", () => {
		it("answers 200 with no changes when the request has no body", async () => {
			const { authorization, section } = await setupSection();

			const response = await api()
				.patch(sectionPath(YEAR, MONTH, section.id))
				.set("Authorization", authorization);

			expect(response.status).toBe(200);
			expect((response.body as SectionBody).name).toBe("Egresos Hogar");
		});

		it.each(NULLABLE_PATCH_FIELDS)(
			"answers 422 for %s null and keeps the section",
			async field => {
				const { authorization, section, periodId } =
					await setupSection();

				const response = await patchSection(authorization, section.id, {
					[field]: null
				});

				expectValidationError(response, [field]);
				expect((await sectionsOf(periodId))[0]).toMatchObject({
					sortOrder: 1,
					countsInTotal: true,
					shareType: "percent"
				});
			}
		);

		it("answers 422 for name null", async () => {
			const { authorization, section } = await setupSection();

			const response = await patchSection(authorization, section.id, {
				name: null
			});

			expectValidationError(response, ["name"]);
		});

		const wrongShapes = Object.entries(WRONG_SHAPE_VALUES)
			.filter(([field]) => !["code", "connect", "type"].includes(field))
			.flatMap(([field, values]) =>
				values
					.filter(
						value => !(field === "description" && value === null)
					)
					.map(value => [field, value] as [string, unknown])
			);

		it.each(wrongShapes)(
			"answers 422 for %s = %j",
			async (field, value) => {
				const { authorization, section, periodId } =
					await setupSection();

				const response = await patchSection(authorization, section.id, {
					[field]: value
				});

				expectValidationError(response, [field]);
				expect((await sectionsOf(periodId))[0]).toMatchObject({
					name: "Egresos Hogar",
					sortOrder: 1,
					countsInTotal: true,
					shareType: "percent"
				});
			}
		);

		it("answers 400 for a JSON null body", async () => {
			const { authorization, section } = await setupSection();

			const response = await api()
				.patch(sectionPath(YEAR, MONTH, section.id))
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("null");

			expectError(response, 400, "BAD_REQUEST");
		});

		it("answers 422 for a JSON array and changes nothing", async () => {
			const { authorization, section } = await setupSection();

			const response = await patchSection(authorization, section.id, [
				{ name: "Lista" }
			]);

			expectError(response, 422, "VALIDATION_FAILED");
			expect((await sectionById(section.id))?.name).toBe("Egresos Hogar");
		});

		it("answers 413 for a body over the size limit and changes nothing", async () => {
			const { authorization, section } = await setupSection();

			const response = await patchSection(authorization, section.id, {
				description: "d".repeat(200_000)
			});

			expectError(response, 413, "PAYLOAD_TOO_LARGE");
			expect((await sectionById(section.id))?.description).toBe(
				"Gastos fijos"
			);
		});
	});

	describe("manipulated urls and sections deleted meanwhile", () => {
		it("answers 404 when editing a section that was just deleted", async () => {
			const { authorization, section } = await setupSection();
			await deleteSection(authorization, section.id);

			const response = await patchSection(authorization, section.id, {
				name: "Zombi"
			});

			expectError(response, 404, "SECTION_NOT_FOUND");
		});

		it("finds the section by its id in uppercase", async () => {
			const { authorization, section } = await setupSection();

			const response = await patchSection(
				authorization,
				section.id.toUpperCase(),
				{ name: "Mayúsculas" }
			);

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				id: section.id,
				name: "Mayúsculas"
			});
		});

		it.each(ANOTHER_RESOURCE_KINDS)(
			"answers 404 for the id of a %s and changes nothing",
			async kind => {
				const { user, authorization, section, periodId } =
					await setupSection();
				const id = await idOfAnother(
					kind,
					user.id,
					periodId,
					section.id
				);

				const response = await patchSection(authorization, id, {
					name: "Cambio"
				});

				expectError(response, 404, "SECTION_NOT_FOUND");
				expect((await sectionById(section.id))?.name).toBe(
					"Egresos Hogar"
				);
			}
		);

		it.each(MALFORMED_IDS)("answers 400 for the id %p", async id => {
			const { authorization } = await setupSection();

			const response = await patchSection(authorization, id, {
				name: "Nada"
			});

			expectError(response, 400, "BAD_REQUEST");
		});

		it("answers 404 for a section of a month another tab just deleted", async () => {
			const { authorization, section } = await setupSection();
			await deletePeriod(authorization);

			const response = await patchSection(authorization, section.id, {
				name: "Zombi"
			});

			expectError(response, 404, "PERIOD_NOT_FOUND");
			expect(await sectionById(section.id)).toBeNull();
		});
	});

	describe("sessions that changed meanwhile", () => {
		it("rejects the token of a user deactivated meanwhile and changes nothing", async () => {
			const { user, authorization, section } = await setupSection();
			await usersRepository().softDelete(user.id);

			const response = await patchSection(authorization, section.id, {
				name: "Cambio"
			});

			expectError(response, 401, "UNAUTHORIZED");
			expect((await sectionById(section.id))?.name).toBe("Egresos Hogar");
		});

		it("edits after the admin role is removed meanwhile", async () => {
			const { user, authorization, section } = await setupSection();
			await usersRepository().update(user.id, { isAdmin: false });

			const response = await patchSection(authorization, section.id, {
				name: "Cambio"
			});

			expect(response.status).toBe(200);
			expect((await sectionById(section.id))?.name).toBe("Cambio");
		});

		it("edits with the same token after the password is reset meanwhile", async () => {
			const { user, authorization, section } = await setupSection();
			await resetPasswordOf(user.id);

			const response = await patchSection(authorization, section.id, {
				name: "Cambio"
			});

			expect(response.status).toBe(200);
			expect((await sectionById(section.id))?.name).toBe("Cambio");
		});
	});
});

describe("DELETE /v1/periods/:year/:month/sections/:id", () => {
	it("answers 409 for a section with rows and keeps the section and its rows", async () => {
		const { authorization, periodId } = await setupMonth();
		const section = await createSection(periodId, { code: "con-filas" });
		const first = await createTransaction(section.id);
		const second = await createTransaction(section.id, {
			description: "Luz",
			amount: 25_000
		});

		const response = await deleteSection(authorization, section.id);

		expectError(response, 409, "SECTION_NOT_EMPTY");
		expect(await sectionById(section.id)).not.toBeNull();
		const rows = await transactionsOf(section.id);
		expect(rows.map(({ id }) => id).sort()).toEqual(
			[first.id, second.id].sort()
		);
	});

	it("answers 204 for an empty section and removes it", async () => {
		const { authorization, periodId } = await setupMonth();
		const section = await createSection(periodId, { code: "vacia" });
		const sibling = await createSection(periodId, { code: "hermana" });

		const response = await deleteSection(authorization, section.id);

		expect(response.status).toBe(204);
		expect(response.body).toEqual({});
		expect(response.text).toBe("");
		expect((await sectionsOf(periodId)).map(({ id }) => id)).toEqual([
			sibling.id
		]);
	});

	it("can be deleted after its rows are gone", async () => {
		const { authorization, periodId } = await setupMonth();
		const section = await createSection(periodId);
		const row = await createTransaction(section.id);
		expectError(
			await deleteSection(authorization, section.id),
			409,
			"SECTION_NOT_EMPTY"
		);
		await testApp()
			.get(DataSource)
			.getRepository(Transaction)
			.delete({ id: row.id });

		const response = await deleteSection(authorization, section.id);

		expect(response.status).toBe(204);
	});

	it("answers 404 for a section of another user and keeps it", async () => {
		const { authorization } = await setupMonth();
		const { user: other } = await createUserWithSession();
		const otherPeriod = await createPeriod(other.id, YEAR, MONTH);
		const otherSection = await createSection(otherPeriod.id);

		const response = await deleteSection(authorization, otherSection.id);

		expectError(response, 404, "SECTION_NOT_FOUND");
		expect(await sectionById(otherSection.id)).not.toBeNull();
	});

	it("answers 404 when the month belongs to another user and keeps the section", async () => {
		const { periodId } = await setupMonth();
		const section = await createSection(periodId);
		const { authorization } = await createUserWithSession();

		const response = await deleteSection(authorization, section.id);

		expectError(response, 404, "PERIOD_NOT_FOUND");
		expect(await sectionById(section.id)).not.toBeNull();
	});

	it("answers 404 for a section of another month and keeps it", async () => {
		const { user, authorization } = await setupMonth();
		const otherPeriod = await createPeriod(user.id, YEAR, MONTH + 1);
		const section = await createSection(otherPeriod.id);

		const response = await deleteSection(authorization, section.id);

		expectError(response, 404, "SECTION_NOT_FOUND");
		expect(await sectionById(section.id)).not.toBeNull();
	});

	it("answers 404 for an unknown UUID", async () => {
		const { authorization } = await setupMonth();

		expectError(
			await deleteSection(authorization, UNKNOWN_ID),
			404,
			"SECTION_NOT_FOUND"
		);
	});

	it("answers 404 when the month does not exist", async () => {
		const { authorization, periodId } = await setupMonth();
		const section = await createSection(periodId);

		const response = await deleteSection(
			authorization,
			section.id,
			YEAR,
			MONTH + 1
		);

		expectError(response, 404, "PERIOD_NOT_FOUND");
		expect(await sectionById(section.id)).not.toBeNull();
	});

	it.each(NOT_UUIDS)("answers 400 for the id %p", async id => {
		const { authorization } = await setupMonth();

		expectError(await deleteSection(authorization, id), 400, "BAD_REQUEST");
	});

	it.each(INVALID_MONTHS)("answers 400 for the month %p", async month => {
		const { authorization, periodId } = await setupMonth();
		const section = await createSection(periodId);

		const response = await deleteSection(
			authorization,
			section.id,
			YEAR,
			month
		);

		expectError(response, 400);
		expect(await sectionById(section.id)).not.toBeNull();
	});

	it("answers 404 to an admin for the section of another user and keeps it", async () => {
		const { periodId } = await setupMonth();
		const section = await createSection(periodId);
		const { authorization } = await createUserWithSession({
			isAdmin: true
		});

		const response = await deleteSection(authorization, section.id);

		expectError(response, 404, "PERIOD_NOT_FOUND");
		expect(await sectionById(section.id)).not.toBeNull();
	});
});

describe("DELETE /v1/periods/:year/:month/sections/:id with unexpected input", () => {
	it("answers 404 when it is deleted twice", async () => {
		const { authorization, periodId } = await setupMonth();
		const section = await createSection(periodId);

		const first = await deleteSection(authorization, section.id);
		const second = await deleteSection(authorization, section.id);

		expect(first.status).toBe(204);
		expectError(second, 404, "SECTION_NOT_FOUND");
	});

	it("answers 204 and 404 for two parallel deletes, never 500", async () => {
		const { authorization, periodId } = await setupMonth();
		const section = await createSection(periodId);

		const responses = await Promise.all([
			deleteSection(authorization, section.id),
			deleteSection(authorization, section.id)
		]);

		const statuses = responses.map(({ status }) => status);
		expect(statuses).not.toContain(500);
		expect(statuses).toContain(204);
		expect(await sectionsOf(periodId)).toHaveLength(0);
	});

	it("deletes the section by its id in uppercase", async () => {
		const { authorization, periodId } = await setupMonth();
		const section = await createSection(periodId);

		const response = await deleteSection(
			authorization,
			section.id.toUpperCase()
		);

		expect(response.status).toBe(204);
		expect(await sectionById(section.id)).toBeNull();
	});

	it.each(ANOTHER_RESOURCE_KINDS)(
		"answers 404 for the id of a %s and deletes nothing",
		async kind => {
			const { user, authorization, periodId } = await setupMonth();
			const section = await createSection(periodId);
			const id = await idOfAnother(kind, user.id, periodId, section.id);

			const response = await deleteSection(authorization, id);

			expectError(response, 404, "SECTION_NOT_FOUND");
			expect(await sectionById(section.id)).not.toBeNull();
			expect(await countOf(Period)).toBe(1);
		}
	);

	it.each(MALFORMED_IDS)("answers 400 for the id %p", async id => {
		const { authorization, periodId } = await setupMonth();
		await createSection(periodId);

		expectError(await deleteSection(authorization, id), 400, "BAD_REQUEST");
		expect(await sectionsOf(periodId)).toHaveLength(1);
	});

	it("answers 404 for a section of a month another tab just deleted", async () => {
		const { authorization, periodId } = await setupMonth();
		const section = await createSection(periodId);
		await deletePeriod(authorization);

		const response = await deleteSection(authorization, section.id);

		expectError(response, 404, "PERIOD_NOT_FOUND");
	});

	it("keeps the section with the same code in the other months", async () => {
		const { user, authorization, periodId } = await setupMonth();
		const section = await createSection(periodId, {
			code: "hogar",
			name: "Hogar"
		});
		const previous = await createPeriod(user.id, YEAR, MONTH - 1);
		const kept = await createSection(previous.id, {
			code: "hogar",
			name: "Hogar"
		});

		const response = await deleteSection(authorization, section.id);

		expect(response.status).toBe(204);
		expect(await sectionById(kept.id)).not.toBeNull();
		expect((await getCodes(authorization)).body).toEqual([
			{ code: "hogar", name: "Hogar" }
		]);
	});

	it("ignores a JSON body sent with the request", async () => {
		const { authorization, periodId } = await setupMonth();
		const section = await createSection(periodId);

		const response = await api()
			.delete(sectionPath(YEAR, MONTH, section.id))
			.set("Authorization", authorization)
			.send({ force: true });

		expect(response.status).toBe(204);
		expect(await sectionById(section.id)).toBeNull();
	});

	it("answers 415 for a plain text body and keeps the section", async () => {
		const { authorization, periodId } = await setupMonth();
		const section = await createSection(periodId);

		const response = await api()
			.delete(sectionPath(YEAR, MONTH, section.id))
			.set("Authorization", authorization)
			.set("Content-Type", "text/plain")
			.send("borrar");

		expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
		expect(await sectionById(section.id)).not.toBeNull();
	});

	it("answers 409 and keeps the row when a row is added while the section is being deleted", async () => {
		const { authorization, periodId } = await setupMonth();
		const section = await createSection(periodId);

		const response = await commitWhileRequestWaits(
			async runner => {
				await runner.manager.insert(Transaction, {
					sectionId: section.id,
					description: "Arriendo",
					amount: 973_750
				});
			},
			() => deleteSection(authorization, section.id),
			'%FROM "sections"%FOR UPDATE%'
		);

		expectError(response, 409, "SECTION_NOT_EMPTY");
		expect(await sectionById(section.id)).not.toBeNull();
		expect(await transactionsOf(section.id)).toHaveLength(1);
	});

	it("rejects the token of a user deactivated meanwhile and keeps the section", async () => {
		const { user, authorization, periodId } = await setupMonth();
		const section = await createSection(periodId);
		await usersRepository().softDelete(user.id);

		const response = await deleteSection(authorization, section.id);

		expectError(response, 401, "UNAUTHORIZED");
		expect(await sectionById(section.id)).not.toBeNull();
	});

	it("deletes after the admin role is removed meanwhile", async () => {
		const { user, authorization, periodId } = await setupAdminMonth();
		const section = await createSection(periodId);
		await usersRepository().update(user.id, { isAdmin: false });

		const response = await deleteSection(authorization, section.id);

		expect(response.status).toBe(204);
		expect(await sectionById(section.id)).toBeNull();
	});

	it("deletes with the same token after the password is reset meanwhile", async () => {
		const { user, authorization, periodId } = await setupMonth();
		const section = await createSection(periodId);
		await resetPasswordOf(user.id);

		const response = await deleteSection(authorization, section.id);

		expect(response.status).toBe(204);
		expect(await sectionById(section.id)).toBeNull();
	});
});

describe("GET /v1/sections/codes", () => {
	it("returns an empty list when the user has no sections", async () => {
		const { authorization } = await createUserWithSession();

		const response = await getCodes(authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual([]);
	});

	it("returns each code with the exact documented shape", async () => {
		const { authorization, periodId } = await setupMonth();
		await createSection(periodId, {
			code: "egresos-hogar",
			name: "Egresos Hogar"
		});

		const response = await getCodes(authorization);

		expect(response.status).toBe(200);
		const [body] = response.body as CodeBody[];
		expect(keysOf(body)).toEqual(["code", "name"]);
		expect(response.body).toEqual([
			{ code: "egresos-hogar", name: "Egresos Hogar" }
		]);
	});

	it("uses the name of the most recent month for each code", async () => {
		const { user, authorization } = await createUserWithSession();
		const march = await createPeriod(user.id, YEAR, 3);
		const january = await createPeriod(user.id, YEAR - 1, 12);
		const september = await createPeriod(user.id, YEAR, 9);
		await createSection(march.id, { code: "hogar", name: "Hogar marzo" });
		await createSection(january.id, { code: "hogar", name: "Hogar viejo" });
		await createSection(september.id, {
			code: "hogar",
			name: "Hogar septiembre"
		});

		const response = await getCodes(authorization);

		expect(response.body).toEqual([
			{ code: "hogar", name: "Hogar septiembre" }
		]);
	});

	it("uses the name of the latest month even when it was created before an earlier month", async () => {
		const { user, authorization } = await createUserWithSession();
		const december = await createPeriod(user.id, YEAR, 12);
		const february = await createPeriod(user.id, YEAR, 2);
		await createSection(december.id, {
			code: "hogar",
			name: "Hogar diciembre"
		});
		await createSection(february.id, {
			code: "hogar",
			name: "Hogar febrero"
		});

		const response = await getCodes(authorization);

		expect(response.body).toEqual([
			{ code: "hogar", name: "Hogar diciembre" }
		]);
	});

	it("takes the most recent year before the most recent month", async () => {
		const { user, authorization } = await createUserWithSession();
		const oldDecember = await createPeriod(user.id, 2025, 12);
		const newJanuary = await createPeriod(user.id, 2026, 1);
		await createSection(newJanuary.id, { code: "hogar", name: "Nuevo" });
		await createSection(oldDecember.id, { code: "hogar", name: "Viejo" });

		const response = await getCodes(authorization);

		expect(response.body).toEqual([{ code: "hogar", name: "Nuevo" }]);
	});

	it("lists each code once, ordered by code", async () => {
		const { user, authorization } = await createUserWithSession();
		const first = await createPeriod(user.id, YEAR, 1);
		const second = await createPeriod(user.id, YEAR, 2);
		await createSection(first.id, { code: "zeta", name: "Zeta" });
		await createSection(first.id, { code: "alfa", name: "Alfa" });
		await createSection(second.id, { code: "zeta", name: "Zeta 2" });
		await createSection(second.id, { code: "medio", name: "Medio" });

		const response = await getCodes(authorization);

		expect(response.body).toEqual([
			{ code: "alfa", name: "Alfa" },
			{ code: "medio", name: "Medio" },
			{ code: "zeta", name: "Zeta 2" }
		]);
	});

	it("does not include the codes of other users", async () => {
		const { authorization, periodId } = await setupMonth();
		await createSection(periodId, { code: "mia", name: "Mía" });
		const { user: other } = await createUserWithSession();
		const otherPeriod = await createPeriod(other.id, YEAR, MONTH);
		await createSection(otherPeriod.id, { code: "ajena", name: "Ajena" });
		await createSection(otherPeriod.id, { code: "mia", name: "De otro" });

		const response = await getCodes(authorization);

		expect(response.body).toEqual([{ code: "mia", name: "Mía" }]);
	});

	it("reflects a section created through the API", async () => {
		const { authorization } = await setupMonth();
		await createdCode(authorization, validBody({ name: "Créditos" }));

		const response = await getCodes(authorization);

		expect(response.body).toEqual([{ code: "creditos", name: "Créditos" }]);
	});

	it("stops listing a code when its last section is deleted", async () => {
		const { authorization, periodId } = await setupMonth();
		const section = await createSection(periodId, { code: "pasajera" });
		await deleteSection(authorization, section.id);

		const response = await getCodes(authorization);

		expect(response.body).toEqual([]);
	});

	it("lists to an admin only their own codes", async () => {
		const { periodId } = await setupMonth();
		await createSection(periodId, { code: "ajena", name: "Ajena" });
		const { periodId: adminPeriodId, authorization } =
			await setupAdminMonth();
		await createSection(adminPeriodId, { code: "propia", name: "Propia" });

		const response = await getCodes(authorization);

		expect(response.body).toEqual([{ code: "propia", name: "Propia" }]);
	});
});

describe("GET /v1/sections/codes with unexpected input", () => {
	it("ignores a userId in the query string and lists only the own codes", async () => {
		const { authorization, periodId } = await setupMonth();
		await createSection(periodId, { code: "mia", name: "Mía" });
		const { user: other } = await createUserWithSession();
		const otherPeriod = await createPeriod(other.id, YEAR, MONTH);
		await createSection(otherPeriod.id, { code: "ajena", name: "Ajena" });

		const response = await api()
			.get(CODES_PATH)
			.query({ userId: other.id, code: "ajena" })
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual([{ code: "mia", name: "Mía" }]);
	});

	it("lists the codes with a trailing slash", async () => {
		const { authorization, periodId } = await setupMonth();
		await createSection(periodId, { code: "mia", name: "Mía" });

		const response = await api()
			.get(`${CODES_PATH}/`)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual([{ code: "mia", name: "Mía" }]);
	});

	it.each([`${CODES_PATH}/extra`, "/v1/sections", `${CODES_PATH}/mia`])(
		"answers 404 NOT_FOUND for the route %p",
		async path => {
			const { authorization, periodId } = await setupMonth();
			await createSection(periodId, { code: "mia", name: "Mía" });

			const response = await api()
				.get(path)
				.set("Authorization", authorization);

			expectError(response, 404, "NOT_FOUND");
		}
	);

	it("lists a single code for names that only differ in case and accents across months", async () => {
		const { user, authorization } = await setupMonth();
		const previous = await createPeriod(user.id, YEAR, MONTH - 1);
		await createSection(previous.id, { code: "hogar", name: "Hogar" });
		await createdCode(authorization, validBody({ name: "HÓGAR" }));

		const response = await getCodes(authorization);

		expect(response.body).toEqual([{ code: "hogar", name: "HÓGAR" }]);
	});

	it("returns names with HTML, emojis and line breaks literally", async () => {
		const { authorization, periodId } = await setupMonth();
		const name = "<b>Hogar</b> 🏠\nÑuñoa";
		await createSection(periodId, { code: "hogar", name });

		const response = await getCodes(authorization);

		expect(response.body).toEqual([{ code: "hogar", name }]);
	});

	it("stops listing the codes of a month another tab just deleted", async () => {
		const { user, authorization, periodId } = await setupMonth();
		await createSection(periodId, { code: "solo-septiembre" });
		const previous = await createPeriod(user.id, YEAR, MONTH - 1);
		await createSection(previous.id, { code: "agosto", name: "Agosto" });
		await deletePeriod(authorization);

		const response = await getCodes(authorization);

		expect(response.body).toEqual([{ code: "agosto", name: "Agosto" }]);
	});

	it("rejects the token of a user deactivated meanwhile", async () => {
		const { user, authorization, periodId } = await setupMonth();
		await createSection(periodId);
		await usersRepository().softDelete(user.id);

		expectError(await getCodes(authorization), 401, "UNAUTHORIZED");
	});

	it("keeps listing after the admin role is removed meanwhile", async () => {
		const { user, authorization, periodId } = await setupAdminMonth();
		await createSection(periodId, { code: "mia", name: "Mía" });
		await usersRepository().update(user.id, { isAdmin: false });

		const response = await getCodes(authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual([{ code: "mia", name: "Mía" }]);
	});

	it("keeps listing with the same token after the password is reset meanwhile", async () => {
		const { user, authorization, periodId } = await setupMonth();
		await createSection(periodId, { code: "mia", name: "Mía" });
		await resetPasswordOf(user.id);

		const response = await getCodes(authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual([{ code: "mia", name: "Mía" }]);
	});
});

async function setupSection() {
	const context = await setupMonth();
	const section = await createSection(context.periodId, {
		code: "egresos-hogar",
		name: "Egresos Hogar",
		description: "Gastos fijos",
		type: "expense",
		sortOrder: 1,
		countsInTotal: true,
		shareType: "percent",
		shareValue: 100
	});

	return { ...context, section };
}

async function setupAdminMonth(): Promise<{
	user: User;
	authorization: string;
	periodId: string;
}> {
	const { user, authorization } = await createUserWithSession({
		isAdmin: true
	});
	const period = await createPeriod(user.id, YEAR, MONTH);

	return { user, authorization, periodId: period.id };
}

async function deletePeriod(authorization: string): Promise<void> {
	await api()
		.delete(`/v1/periods/${YEAR}/${MONTH}`)
		.set("Authorization", authorization)
		.expect(204);
}

async function resetPasswordOf(userId: string): Promise<void> {
	await usersRepository().update(userId, {
		password: "$2b$04$another-not-real-hash"
	});
}

async function countOf(entity: new () => object): Promise<number> {
	return await testApp().get(DataSource).getRepository(entity).count();
}

async function idOfAnother(
	kind: (typeof ANOTHER_RESOURCE_KINDS)[number],
	userId: string,
	periodId: string,
	sectionId: string
): Promise<string> {
	if (kind === "period") return periodId;
	if (kind === "user") return userId;

	return (await createTransaction(sectionId)).id;
}

async function commitWhileRequestWaits(
	lockingStatement: (runner: QueryRunner) => Promise<void>,
	send: () => Promise<Response>,
	waitingQueryPattern: string
): Promise<Response> {
	const runner = testApp().get(DataSource).createQueryRunner();
	await runner.connect();
	await runner.startTransaction();
	try {
		await lockingStatement(runner);
		const pending = send();
		await waitUntilQueryIsBlocked(waitingQueryPattern);
		await runner.commitTransaction();

		return await pending;
	} finally {
		if (runner.isTransactionActive) await runner.rollbackTransaction();
		await runner.release();
	}
}

async function waitUntilQueryIsBlocked(queryPattern: string): Promise<void> {
	const dataSource = testApp().get(DataSource);
	for (let attempt = 0; attempt < 500; attempt++) {
		const [{ count }] = await dataSource.query<{ count: number }[]>(
			`SELECT count(*)::int AS count FROM pg_stat_activity
			WHERE datname = current_database()
				AND wait_event_type = 'Lock'
				AND query LIKE $1`,
			[queryPattern]
		);
		if (count > 0) return;
		await new Promise(resolve => setTimeout(resolve, 10));
	}

	throw new Error(`No query like ${queryPattern} waited for the lock`);
}
