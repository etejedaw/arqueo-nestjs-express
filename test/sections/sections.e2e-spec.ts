import type { Response, Test } from "supertest";
import { DataSource } from "typeorm";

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
import { createTransaction, sectionsOf } from "../helpers/factories.helper";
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
const MAX_INT = 2_147_483_647;
const SECTION_RESPONSE_KEYS = [
	"code",
	"countsInTotal",
	"description",
	"id",
	"name",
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
const WRONG_TYPE_VALUES: Record<string, unknown[]> = {
	name: [9, true, null, [], ["Hogar"], {}, { a: 1 }, "", "   ", "!!!"],
	type: [null, 9, [], {}, "other", "INCOME", ""],
	description: [9, true, [], ["a"], {}],
	sortOrder: [
		"9",
		9.5,
		-1,
		null,
		true,
		[],
		[1],
		{},
		"abc",
		2_147_483_648,
		1e20
	],
	countsInTotal: ["false", "true", 0, 1, null, [], {}],
	shareType: [null, 9, [], {}, "other", "PERCENT"],
	shareValue: ["9", 9.5, -1, null, true, [], {}, "abc", 1e20],
	code: [9, true, [], {}],
	connect: ["false", "true", 0, 1, [], {}]
};
const NULLABLE_PATCH_FIELDS = [
	"sortOrder",
	"countsInTotal",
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
			shareType: "fixed",
			shareValue: 150_000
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
				shareType: "percent",
				shareValue: 100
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
				shareType: "fixed",
				shareValue: 150_000
			});
			const [stored] = await sectionsOf(periodId);
			expect(stored).toMatchObject({
				countsInTotal: false,
				shareType: "fixed",
				sortOrder: 3
			});
			expect(String(stored.shareValue)).toBe("150000");
		});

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
		const cases = Object.entries(WRONG_TYPE_VALUES).flatMap(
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
	});

	describe("parallel requests", () => {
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
});

describe("PATCH /v1/periods/:year/:month/sections/:id", () => {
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

	describe("editing", () => {
		it.each([
			["name", "Egresos del Hogar"],
			["description", "Otra descripción"],
			["sortOrder", 7],
			["countsInTotal", false],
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
				shareType: "percent",
				shareValue: 100,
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
				shareType: "fixed",
				shareValue: 150_000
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
				shareType: "percent",
				shareValue: 100
			});
			expect(await sectionsOf(periodId)).toEqual(before);
		});

		it("answers 200 with no changes when the request has no body", async () => {
			const { authorization, section } = await setupSection();

			const response = await api()
				.patch(sectionPath(YEAR, MONTH, section.id))
				.set("Authorization", authorization);

			expect(response.status).toBe(200);
			expect((response.body as SectionBody).name).toBe("Egresos Hogar");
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
	});

	describe("invalid bodies", () => {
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

		const cases = Object.entries(WRONG_TYPE_VALUES)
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

		it("answers 404 when editing a section that was just deleted", async () => {
			const { authorization, section } = await setupSection();
			await deleteSection(authorization, section.id);

			const response = await patchSection(authorization, section.id, {
				name: "Zombi"
			});

			expectError(response, 404, "SECTION_NOT_FOUND");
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
});
