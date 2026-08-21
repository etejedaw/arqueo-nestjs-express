import { DataSource } from "typeorm";

import { Period } from "../../src/periods/entities/period.entity";
import { Section } from "../../src/sections/entities/section.entity";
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
	periodsOf,
	sectionsOf
} from "../helpers/factories.helper";
import {
	expectError,
	expectValidationError,
	keysOf
} from "../helpers/http.helper";

const PERIODS_PATH = "/v1/periods";
const PERIOD_KEYS = ["id", "month", "year"];
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;
const MIN_MONTH = 1;
const MAX_MONTH = 12;

interface SectionConfiguration {
	code: string;
	name: string;
	description: string | null;
	type: string;
	sortOrder: number;
	countsInTotal: boolean;
	shareType: string;
	shareValue: number;
}

function configurationOf(section: Section): SectionConfiguration {
	return {
		code: section.code,
		name: section.name,
		description: section.description,
		type: section.type,
		sortOrder: section.sortOrder,
		countsInTotal: section.countsInTotal,
		shareType: section.shareType,
		shareValue: section.shareValue
	};
}

function configurationsOf(sections: Section[]): SectionConfiguration[] {
	return sections.map(configurationOf);
}

function codesOf(sections: Section[]): string[] {
	return sections.map(({ code }) => code).sort();
}

async function sectionsOfMonth(
	userId: string,
	year: number,
	month: number
): Promise<Section[]> {
	const periods = await periodsOf(userId);
	const period = periods.find(
		item => item.year === year && item.month === month
	);
	if (!period) throw new Error(`Period ${year}-${month} was not created`);

	return await sectionsOf(period.id);
}

async function countOf(entity: new () => object): Promise<number> {
	return await testApp().get(DataSource).getRepository(entity).count();
}

async function seedConfiguredSections(periodId: string): Promise<Section[]> {
	return [
		await createSection(periodId, {
			code: "arriendo",
			name: "Arriendo",
			description: "Departamento",
			type: "expense",
			sortOrder: 2,
			countsInTotal: false,
			shareType: "fixed",
			shareValue: 450_000
		}),
		await createSection(periodId, {
			code: "sueldo",
			name: "Sueldo",
			description: null,
			type: "income",
			sortOrder: 1,
			countsInTotal: true,
			shareType: "percent",
			shareValue: 60
		})
	];
}

function create(authorization: string, body: unknown) {
	return api()
		.post(PERIODS_PATH)
		.set("Authorization", authorization)
		.send(body as object);
}

useTestApp();

describe("POST /v1/periods", () => {
	describe("session", () => {
		it("rejects a request without a session", async () => {
			const response = await api()
				.post(PERIODS_PATH)
				.send({ year: 2026, month: 9 });

			expectError(response, 401, "UNAUTHORIZED");
			expect(await countOf(Period)).toBe(0);
		});

		it("rejects a garbage token", async () => {
			const response = await api()
				.post(PERIODS_PATH)
				.set("Authorization", "Bearer garbage")
				.send({ year: 2026, month: 9 });

			expectError(response, 401, "UNAUTHORIZED");
			expect(await countOf(Period)).toBe(0);
		});

		it("rejects the token of a deleted user", async () => {
			const { user } = await createUserWithSession();
			const authorization = bearer(await signAccessToken(user.id));
			await testApp().get(DataSource).getRepository(User).delete(user.id);

			const response = await create(authorization, {
				year: 2026,
				month: 9
			});

			expectError(response, 401, "UNAUTHORIZED");
			expect(await countOf(Period)).toBe(0);
		});
	});

	describe("creating a month", () => {
		it("answers 201 with the exact shape and stores the period", async () => {
			const { user, authorization } = await createUserWithSession();

			const response = await create(authorization, {
				year: 2026,
				month: 9
			});

			expect(response.status).toBe(201);
			expect(response.body).toEqual({
				id: expect.any(String) as string,
				year: 2026,
				month: 9
			});
			expect(keysOf(response.body)).toEqual(PERIOD_KEYS);
			const [stored] = await periodsOf(user.id);
			expect(stored).toMatchObject({
				id: (response.body as { id: string }).id,
				year: 2026,
				month: 9
			});
		});

		it("is born empty when the user has no other months", async () => {
			const { user, authorization } = await createUserWithSession();

			const response = await create(authorization, {
				year: 2026,
				month: 9
			});

			expect(response.status).toBe(201);
			expect(
				await sectionsOf((response.body as { id: string }).id)
			).toEqual([]);
			expect(await periodsOf(user.id)).toHaveLength(1);
		});

		it("is born empty when the only other months have no sections", async () => {
			const { user, authorization } = await createUserWithSession();
			await createPeriod(user.id, 2026, 8);

			const response = await create(authorization, {
				year: 2026,
				month: 9
			});

			expect(response.status).toBe(201);
			expect(
				await sectionsOf((response.body as { id: string }).id)
			).toEqual([]);
		});

		it("accepts the boundary years and months", async () => {
			const { user, authorization } = await createUserWithSession();

			const bodies = [
				{ year: MIN_YEAR, month: MIN_MONTH },
				{ year: MAX_YEAR, month: MAX_MONTH },
				{ year: MIN_YEAR, month: MAX_MONTH },
				{ year: MAX_YEAR, month: MIN_MONTH }
			];
			for (const body of bodies) {
				const response = await create(authorization, body);
				expect(response.status).toBe(201);
				expect(response.body).toMatchObject(body);
			}

			expect(await periodsOf(user.id)).toHaveLength(4);
		});
	});

	describe("copying the sections", () => {
		it("copies the full configuration of the closest previous month without rows", async () => {
			const { user, authorization } = await createUserWithSession();
			const source = await createPeriod(user.id, 2026, 8);
			const sourceSections = await seedConfiguredSections(source.id);
			await createTransaction(sourceSections[0].id);
			await createTransaction(sourceSections[1].id);

			const response = await create(authorization, {
				year: 2026,
				month: 9
			});

			expect(response.status).toBe(201);
			const copies = await sectionsOf((response.body as Period).id);
			expect(configurationsOf(copies)).toEqual(
				configurationsOf(await sectionsOf(source.id))
			);
			expect(configurationsOf(copies)).toEqual([
				{
					code: "sueldo",
					name: "Sueldo",
					description: null,
					type: "income",
					sortOrder: 1,
					countsInTotal: true,
					shareType: "percent",
					shareValue: 60
				},
				{
					code: "arriendo",
					name: "Arriendo",
					description: "Departamento",
					type: "expense",
					sortOrder: 2,
					countsInTotal: false,
					shareType: "fixed",
					shareValue: 450_000
				}
			]);
			expect(await countOf(Section)).toBe(4);
		});

		it("creates rows nowhere: the copied sections have no transactions", async () => {
			const { user, authorization } = await createUserWithSession();
			const source = await createPeriod(user.id, 2026, 8);
			const [section] = await seedConfiguredSections(source.id);
			await createTransaction(section.id);

			const response = await create(authorization, {
				year: 2026,
				month: 9
			});

			const transactionsCount = await testApp()
				.get(DataSource)
				.query<{ count: string }[]>(
					"SELECT count(*) FROM transactions WHERE section_id <> $1",
					[section.id]
				);
			expect(response.status).toBe(201);
			expect(Number(transactionsCount[0].count)).toBe(0);
		});

		it("copies the next closest month when there is no previous one", async () => {
			const { user, authorization } = await createUserWithSession();
			const later = await createPeriod(user.id, 2026, 11);
			await seedConfiguredSections(later.id);

			const response = await create(authorization, {
				year: 2026,
				month: 9
			});

			expect(response.status).toBe(201);
			expect(
				configurationsOf(await sectionsOf((response.body as Period).id))
			).toEqual(configurationsOf(await sectionsOf(later.id)));
		});

		it("prefers the previous month over a closer next one", async () => {
			const { user, authorization } = await createUserWithSession();
			const earlier = await createPeriod(user.id, 2026, 1);
			const later = await createPeriod(user.id, 2026, 9);
			await createSection(earlier.id, { code: "from-earlier" });
			await createSection(later.id, { code: "from-later" });

			const response = await create(authorization, {
				year: 2026,
				month: 8
			});

			expect(response.status).toBe(201);
			expect(
				codesOf(await sectionsOf((response.body as Period).id))
			).toEqual(["from-earlier"]);
		});

		it("copies from 2026-01 when creating 2026-03 with 2026-01 and 2026-05", async () => {
			const { user, authorization } = await createUserWithSession();
			const january = await createPeriod(user.id, 2026, 1);
			const may = await createPeriod(user.id, 2026, 5);
			await createSection(january.id, { code: "from-january" });
			await createSection(may.id, { code: "from-may" });

			const response = await create(authorization, {
				year: 2026,
				month: 3
			});

			expect(response.status).toBe(201);
			expect(
				codesOf(await sectionsOf((response.body as Period).id))
			).toEqual(["from-january"]);
		});

		it("copies from 2026-05 when creating 2026-02 with 2026-05 and 2026-08", async () => {
			const { user, authorization } = await createUserWithSession();
			const may = await createPeriod(user.id, 2026, 5);
			const august = await createPeriod(user.id, 2026, 8);
			await createSection(may.id, { code: "from-may" });
			await createSection(august.id, { code: "from-august" });

			const response = await create(authorization, {
				year: 2026,
				month: 2
			});

			expect(response.status).toBe(201);
			expect(
				codesOf(await sectionsOf((response.body as Period).id))
			).toEqual(["from-may"]);
		});

		it("takes the closest previous month across a year boundary", async () => {
			const { user, authorization } = await createUserWithSession();
			const december = await createPeriod(user.id, 2025, 12);
			const older = await createPeriod(user.id, 2025, 3);
			await createSection(december.id, { code: "from-december" });
			await createSection(older.id, { code: "from-march" });

			const response = await create(authorization, {
				year: 2026,
				month: 1
			});

			expect(response.status).toBe(201);
			expect(
				codesOf(await sectionsOf((response.body as Period).id))
			).toEqual(["from-december"]);
		});

		it("takes the closest next month across a year boundary", async () => {
			const { user, authorization } = await createUserWithSession();
			const january = await createPeriod(user.id, 2027, 1);
			const later = await createPeriod(user.id, 2027, 6);
			await createSection(january.id, { code: "from-january" });
			await createSection(later.id, { code: "from-june" });

			const response = await create(authorization, {
				year: 2026,
				month: 12
			});

			expect(response.status).toBe(201);
			expect(
				codesOf(await sectionsOf((response.body as Period).id))
			).toEqual(["from-january"]);
		});

		it("copies only months of the same user even when another user has closer months", async () => {
			const { user, authorization } = await createUserWithSession();
			const { user: otherUser } = await createUserWithSession();
			const mine = await createPeriod(user.id, 2026, 1);
			const closer = await createPeriod(otherUser.id, 2026, 8);
			await createSection(mine.id, { code: "mine" });
			await createSection(closer.id, { code: "theirs" });

			const response = await create(authorization, {
				year: 2026,
				month: 9
			});

			expect(response.status).toBe(201);
			expect(
				codesOf(await sectionsOf((response.body as Period).id))
			).toEqual(["mine"]);
		});

		it("is born empty when only another user has months", async () => {
			const { user, authorization } = await createUserWithSession();
			const { user: otherUser } = await createUserWithSession();
			const theirs = await createPeriod(otherUser.id, 2026, 8);
			await createSection(theirs.id, { code: "theirs" });

			const response = await create(authorization, {
				year: 2026,
				month: 9
			});

			expect(response.status).toBe(201);
			expect(await sectionsOf((response.body as Period).id)).toEqual([]);
			expect(await periodsOf(user.id)).toHaveLength(1);
			expect(await periodsOf(otherUser.id)).toHaveLength(1);
		});

		it("creates new section records with the same code", async () => {
			const { user, authorization } = await createUserWithSession();
			const source = await createPeriod(user.id, 2026, 8);
			const originals = await seedConfiguredSections(source.id);

			const response = await create(authorization, {
				year: 2026,
				month: 9
			});

			const copies = await sectionsOf((response.body as Period).id);
			const originalIds = originals.map(({ id }) => id);
			expect(copies).toHaveLength(2);
			for (const copy of copies) {
				expect(originalIds).not.toContain(copy.id);
				expect(copy.periodId).toBe((response.body as Period).id);
			}
			expect(codesOf(copies)).toEqual(codesOf(originals));
		});

		it("leaves the original sections untouched when the copy is edited", async () => {
			const { user, authorization } = await createUserWithSession();
			const source = await createPeriod(user.id, 2026, 8);
			await seedConfiguredSections(source.id);
			const before = configurationsOf(await sectionsOf(source.id));
			const created = await create(authorization, {
				year: 2026,
				month: 9
			});
			const copies = await sectionsOf((created.body as Period).id);
			const copy = copies.find(({ code }) => code === "arriendo");

			const response = await api()
				.patch(
					`${PERIODS_PATH}/2026/9/sections/${copy?.id ?? "missing"}`
				)
				.set("Authorization", authorization)
				.send({ name: "Arriendo nuevo", shareValue: 1 });

			expect(response.status).toBe(200);
			expect(configurationsOf(await sectionsOf(source.id))).toEqual(
				before
			);
			const edited = await sectionsOf((created.body as Period).id);
			expect(edited.map(({ name }) => name).sort()).toEqual([
				"Arriendo nuevo",
				"Sueldo"
			]);
		});

		it("copies the sections of the source period only once", async () => {
			const { user, authorization } = await createUserWithSession();
			const source = await createPeriod(user.id, 2026, 8);
			await seedConfiguredSections(source.id);

			await create(authorization, { year: 2026, month: 9 });

			expect(await sectionsOf(source.id)).toHaveLength(2);
			expect(await countOf(Section)).toBe(4);
		});
	});

	describe("repeated and parallel requests", () => {
		it("answers 409 when the period already exists and does not duplicate sections", async () => {
			const { user, authorization } = await createUserWithSession();
			const source = await createPeriod(user.id, 2026, 8);
			await seedConfiguredSections(source.id);
			const first = await create(authorization, {
				year: 2026,
				month: 9
			});

			const second = await create(authorization, {
				year: 2026,
				month: 9
			});

			expect(first.status).toBe(201);
			expectError(second, 409, "PERIOD_ALREADY_EXISTS");
			expect(await periodsOf(user.id)).toHaveLength(2);
			expect(await sectionsOf((first.body as Period).id)).toHaveLength(2);
			expect(await countOf(Section)).toBe(4);
		});

		it("answers 409 for a period created directly in the database", async () => {
			const { user, authorization } = await createUserWithSession();
			await createPeriod(user.id, 2026, 9);

			const response = await create(authorization, {
				year: 2026,
				month: 9
			});

			expectError(response, 409, "PERIOD_ALREADY_EXISTS");
			expect(await periodsOf(user.id)).toHaveLength(1);
		});

		it("lets two users create the same year and month", async () => {
			const { user, authorization } = await createUserWithSession();
			const { user: otherUser, authorization: otherAuthorization } =
				await createUserWithSession();

			const first = await create(authorization, { year: 2026, month: 9 });
			const second = await create(otherAuthorization, {
				year: 2026,
				month: 9
			});

			expect(first.status).toBe(201);
			expect(second.status).toBe(201);
			expect(await periodsOf(user.id)).toHaveLength(1);
			expect(await periodsOf(otherUser.id)).toHaveLength(1);
		});

		it("answers one 201 and one 409 for two identical parallel requests, with a single copy of the sections", async () => {
			const { user, authorization } = await createUserWithSession();
			const source = await createPeriod(user.id, 2026, 8);
			await seedConfiguredSections(source.id);

			const responses = await Promise.all([
				create(authorization, { year: 2026, month: 9 }),
				create(authorization, { year: 2026, month: 9 })
			]);

			expect(responses.map(({ status }) => status).sort()).toEqual([
				201, 409
			]);
			const periods = await periodsOf(user.id);
			expect(periods).toHaveLength(2);
			expect(await sectionsOfMonth(user.id, 2026, 9)).toHaveLength(2);
			expect(await countOf(Section)).toBe(4);
		});

		it("answers one 201 and the rest 409 for many identical parallel requests", async () => {
			const { user, authorization } = await createUserWithSession();
			const source = await createPeriod(user.id, 2026, 8);
			await seedConfiguredSections(source.id);

			const responses = await Promise.all(
				Array.from({ length: 5 }, () =>
					create(authorization, { year: 2026, month: 9 })
				)
			);

			const statuses = responses.map(({ status }) => status);
			expect(statuses.filter(status => status === 201)).toHaveLength(1);
			expect(statuses.filter(status => status === 409)).toHaveLength(4);
			expect(await periodsOf(user.id)).toHaveLength(2);
			expect(await countOf(Section)).toBe(4);
		});

		it("answers one 201 and one 409 for two parallel requests on an empty account", async () => {
			const { user, authorization } = await createUserWithSession();

			const responses = await Promise.all([
				create(authorization, { year: 2026, month: 9 }),
				create(authorization, { year: 2026, month: 9 })
			]);

			expect(responses.map(({ status }) => status).sort()).toEqual([
				201, 409
			]);
			expect(await periodsOf(user.id)).toHaveLength(1);
		});
	});

	describe("input validation", () => {
		const validBody = { year: 2026, month: 9 };

		it.each([
			["a missing year", { month: 9 }, ["year"]],
			["a missing month", { year: 2026 }, ["month"]],
			["an empty object", {}, ["year", "month"]],
			["a null year", { year: null, month: 9 }, ["year"]],
			["a null month", { year: 2026, month: null }, ["month"]],
			["a year as text", { year: "2026", month: 9 }, ["year"]],
			["a month as text", { year: 2026, month: "9" }, ["month"]],
			["a year of letters", { year: "abc", month: 9 }, ["year"]],
			["a month of letters", { year: 2026, month: "abc" }, ["month"]],
			["a decimal year", { year: 2026.5, month: 9 }, ["year"]],
			["a decimal month", { year: 2026, month: 9.5 }, ["month"]],
			["a negative year", { year: -2026, month: 9 }, ["year"]],
			["a negative month", { year: 2026, month: -1 }, ["month"]],
			["a year of zero", { year: 0, month: 9 }, ["year"]],
			["a month of zero", { year: 2026, month: 0 }, ["month"]],
			["a year below the minimum", { year: 1999, month: 9 }, ["year"]],
			["a year above the maximum", { year: 2101, month: 9 }, ["year"]],
			["a month above twelve", { year: 2026, month: 13 }, ["month"]],
			["an enormous year", { year: 1e20, month: 9 }, ["year"]],
			["an enormous month", { year: 2026, month: 1e20 }, ["month"]],
			[
				"a year beyond 32 bits",
				{ year: 2_147_483_648, month: 9 },
				["year"]
			],
			[
				"a month beyond 32 bits",
				{ year: 2026, month: 2_147_483_648 },
				["month"]
			],
			["a boolean year", { year: true, month: 9 }, ["year"]],
			["a boolean month", { year: 2026, month: false }, ["month"]],
			["a boolean as text", { year: "false", month: 9 }, ["year"]],
			["an array year", { year: [2026], month: 9 }, ["year"]],
			["an array month", { year: 2026, month: [9] }, ["month"]],
			["an empty array year", { year: [], month: 9 }, ["year"]],
			["an object year", { year: { value: 2026 }, month: 9 }, ["year"]],
			["an object month", { year: 2026, month: { value: 9 } }, ["month"]],
			["an empty string year", { year: "", month: 9 }, ["year"]],
			["a spaces month", { year: 2026, month: "   " }, ["month"]],
			[
				"a sql injection year",
				{ year: "1; DROP TABLE periods", month: 9 },
				["year"]
			],
			["an html month", { year: 2026, month: "<b>9</b>" }, ["month"]],
			[
				"both fields invalid",
				{ year: "abc", month: 99 },
				["year", "month"]
			]
		])("answers 422 for %s", async (_, body, fields) => {
			const { user, authorization } = await createUserWithSession();

			const response = await create(authorization, body);

			expectValidationError(response, fields);
			expect(await periodsOf(user.id)).toEqual([]);
		});

		it.each([
			["an extra field", { ...validBody, extra: true }],
			["a user id", { ...validBody, userId: "someone-else" }],
			[
				"an id",
				{ ...validBody, id: "11111111-1111-4111-8111-111111111111" }
			],
			["a sections list", { ...validBody, sections: [] }],
			["a nested object", { ...validBody, period: { year: 2026 } }]
		])("answers 422 for %s", async (_, body) => {
			const { user, authorization } = await createUserWithSession();

			const response = await create(authorization, body);

			expectError(response, 422, "VALIDATION_FAILED");
			expect(await periodsOf(user.id)).toEqual([]);
		});

		it.each([
			["a null body", "null"],
			["a number body", "9"],
			["an array body", "[]"],
			["an array with a period", '[{"year":2026,"month":9}]'],
			["a string body", '"2026-09"']
		])("never answers a 500 for %s", async (_, rawBody) => {
			const { user, authorization } = await createUserWithSession();

			const response = await api()
				.post(PERIODS_PATH)
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send(rawBody);

			expect([400, 422]).toContain(response.status);
			expect(await periodsOf(user.id)).toEqual([]);
		});

		it("answers 422 for an empty body without content type", async () => {
			const { user, authorization } = await createUserWithSession();

			const response = await api()
				.post(PERIODS_PATH)
				.set("Authorization", authorization);

			expectValidationError(response, ["year", "month"]);
			expect(await periodsOf(user.id)).toEqual([]);
		});

		it("answers 400 for a body that is not valid json", async () => {
			const { user, authorization } = await createUserWithSession();

			const response = await api()
				.post(PERIODS_PATH)
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("{year: 2026, month: 9");

			expectError(response, 400, "BAD_REQUEST");
			expect(await periodsOf(user.id)).toEqual([]);
		});

		it("answers 415 for a plain text body", async () => {
			const { user, authorization } = await createUserWithSession();

			const response = await api()
				.post(PERIODS_PATH)
				.set("Authorization", authorization)
				.set("Content-Type", "text/plain")
				.send("year=2026&month=9");

			expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
			expect(await periodsOf(user.id)).toEqual([]);
		});

		it("answers 415 for a form-encoded body", async () => {
			const { user, authorization } = await createUserWithSession();

			const response = await api()
				.post(PERIODS_PATH)
				.set("Authorization", authorization)
				.type("form")
				.send({ year: "2026", month: "9" });

			expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
			expect(await periodsOf(user.id)).toEqual([]);
		});

		it.each([
			[MIN_YEAR, MIN_MONTH],
			[MAX_YEAR, MAX_MONTH]
		])("accepts the limits %s-%s", async (year, month) => {
			const { user, authorization } = await createUserWithSession();

			const response = await create(authorization, { year, month });

			expect(response.status).toBe(201);
			expect(response.body).toMatchObject({ year, month });
			expect(await periodsOf(user.id)).toHaveLength(1);
		});

		it.each([
			[MIN_YEAR - 1, MIN_MONTH],
			[MAX_YEAR + 1, MAX_MONTH],
			[2026, MIN_MONTH - 1],
			[2026, MAX_MONTH + 1]
		])("rejects just past the limits %s-%s", async (year, month) => {
			const { user, authorization } = await createUserWithSession();

			const response = await create(authorization, { year, month });

			expectValidationError(response, [year === 2026 ? "month" : "year"]);
			expect(await periodsOf(user.id)).toEqual([]);
		});

		it("stores nothing when the body is invalid even if a source month exists", async () => {
			const { user, authorization } = await createUserWithSession();
			const source = await createPeriod(user.id, 2026, 8);
			await seedConfiguredSections(source.id);

			const response = await create(authorization, {
				year: 2026,
				month: 13
			});

			expectValidationError(response, ["month"]);
			expect(await periodsOf(user.id)).toHaveLength(1);
			expect(await countOf(Section)).toBe(2);
		});
	});
});
