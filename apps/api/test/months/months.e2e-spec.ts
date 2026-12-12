import type { Response } from "supertest";
import { DataSource } from "typeorm";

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
	createSeries,
	createTransaction,
	createTransactionItem,
	periodsOf,
	sectionsOf,
	seriesById,
	usersRepository
} from "../helpers/factories.helper";
import {
	expectError,
	expectValidationError,
	keysOf
} from "../helpers/http.helper";
import {
	expectSeriesInvariants,
	seriesMonths,
	storedSeriesRows
} from "../helpers/series.helper";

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
			sortOrder: 1,
			countsInTotal: false,
			shareType: "fixed",
			shareValue: 450_000
		}),
		await createSection(periodId, {
			code: "sueldo",
			name: "Sueldo",
			description: null,
			type: "income",
			sortOrder: 0,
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
					sortOrder: 0,
					countsInTotal: true,
					shareType: "percent",
					shareValue: 60
				},
				{
					code: "arriendo",
					name: "Arriendo",
					description: "Departamento",
					type: "expense",
					sortOrder: 1,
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

	describe("conflicts", () => {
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
	});

	describe("input validation", () => {
		const validBody = { year: 2026, month: 9 };

		it.each([
			["a missing year", { month: 9 }, ["year"]],
			["a missing month", { year: 2026 }, ["month"]],
			["an empty object", {}, ["year", "month"]],
			["a year below the minimum", { year: 1999, month: 9 }, ["year"]],
			["a year above the maximum", { year: 2101, month: 9 }, ["year"]],
			["a month of zero", { year: 2026, month: 0 }, ["month"]],
			["a month above twelve", { year: 2026, month: 13 }, ["month"]],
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

		it("accepts a json content type with a charset", async () => {
			const { user, authorization } = await createUserWithSession();

			const response = await api()
				.post(PERIODS_PATH)
				.set("Authorization", authorization)
				.set("Content-Type", "application/json; charset=utf-8")
				.send(JSON.stringify(validBody));

			expect(response.status).toBe(201);
			expect(await periodsOf(user.id)).toHaveLength(1);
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

describe("POST /v1/periods with unexpected input", () => {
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
			const conflict = responses.find(({ status }) => status === 409);
			expectError(conflict as Response, 409, "PERIOD_ALREADY_EXISTS");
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

		it("creates two different months at once, both with a copy of the same sections", async () => {
			const { user, authorization } = await createUserWithSession();
			const source = await createPeriod(user.id, 2026, 8);
			await seedConfiguredSections(source.id);

			const responses = await Promise.all([
				create(authorization, { year: 2026, month: 9 }),
				create(authorization, { year: 2026, month: 10 })
			]);

			expect(responses.map(({ status }) => status)).toEqual([201, 201]);
			expect(codesOf(await sectionsOfMonth(user.id, 2026, 9))).toEqual([
				"arriendo",
				"sueldo"
			]);
			expect(codesOf(await sectionsOfMonth(user.id, 2026, 10))).toEqual([
				"arriendo",
				"sueldo"
			]);
			expect(await countOf(Section)).toBe(6);
		});

		it("never leaves a partial copy when the source month is deleted at the same time", async () => {
			const { user, authorization } = await createUserWithSession();
			const source = await createPeriod(user.id, 2026, 8);
			await seedConfiguredSections(source.id);

			const [created, deleted] = await Promise.all([
				create(authorization, { year: 2026, month: 9 }),
				api()
					.delete(`${PERIODS_PATH}/2026/8`)
					.set("Authorization", authorization)
			]);

			expect(created.status).toBe(201);
			expect(deleted.status).toBe(204);
			const periods = await periodsOf(user.id);
			expect(periods.map(({ year, month }) => [year, month])).toEqual([
				[2026, 9]
			]);
			const copies = codesOf(await sectionsOfMonth(user.id, 2026, 9));
			expect([[], ["arriendo", "sueldo"]]).toContainEqual(copies);
		});

		it("lets the user create a month again after deleting it, copying from the nearest month", async () => {
			const { user, authorization } = await createUserWithSession();
			const august = await createPeriod(user.id, 2026, 8);
			await createSection(august.id, { code: "from-august" });
			const first = await create(authorization, { year: 2026, month: 9 });
			await createSection((first.body as Period).id, {
				code: "only-in-september"
			});
			await api()
				.delete(`${PERIODS_PATH}/2026/9`)
				.set("Authorization", authorization)
				.expect(204);

			const response = await create(authorization, {
				year: 2026,
				month: 9
			});

			expect(response.status).toBe(201);
			expect((response.body as Period).id).not.toBe(
				(first.body as Period).id
			);
			expect(
				codesOf(await sectionsOf((response.body as Period).id))
			).toEqual(["from-august"]);
		});
	});

	describe("wrong types and shapes", () => {
		it.each([
			["a null year", { year: null, month: 9 }, ["year"]],
			["a null month", { year: 2026, month: null }, ["month"]],
			["a year as text", { year: "2026", month: 9 }, ["year"]],
			["a month as text", { year: 2026, month: "9" }, ["month"]],
			[
				"a month as text with a leading zero",
				{ year: 2026, month: "09" },
				["month"]
			],
			["a year of letters", { year: "abc", month: 9 }, ["year"]],
			["a month of letters", { year: 2026, month: "abc" }, ["month"]],
			["a decimal year", { year: 2026.5, month: 9 }, ["year"]],
			["a decimal month", { year: 2026, month: 9.5 }, ["month"]],
			["a negative year", { year: -2026, month: 9 }, ["year"]],
			["a negative month", { year: 2026, month: -1 }, ["month"]],
			["a year of zero", { year: 0, month: 9 }, ["year"]],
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
				"the year and the month swapped",
				{ year: 9, month: 2026 },
				["year", "month"]
			],
			["a month name", { year: 2026, month: "septiembre" }, ["month"]],
			[
				"a month name in English",
				{ year: 2026, month: "September" },
				["month"]
			]
		])("answers 422 for %s", async (_, body, fields) => {
			const { user, authorization } = await createUserWithSession();

			const response = await create(authorization, body);

			expectValidationError(response, fields);
			expect(await periodsOf(user.id)).toEqual([]);
		});

		it("answers 422 for a single date string in place of the year and the month", async () => {
			const { user, authorization } = await createUserWithSession();

			const response = await create(authorization, { date: "2026-09" });

			expectValidationError(response, ["year", "month", "date"]);
			expect(await periodsOf(user.id)).toEqual([]);
		});

		it.each([
			["a null body", "null", 400, "BAD_REQUEST"],
			["a number body", "9", 400, "BAD_REQUEST"],
			["a string body", '"2026-09"', 400, "BAD_REQUEST"],
			["a boolean body", "true", 400, "BAD_REQUEST"],
			["an array body", "[]", 422, "VALIDATION_FAILED"],
			[
				"an array with a period",
				'[{"year":2026,"month":9}]',
				422,
				"VALIDATION_FAILED"
			],
			["a NaN month", '{"year":2026,"month":NaN}', 400, "BAD_REQUEST"],
			[
				"an Infinity year",
				'{"year":Infinity,"month":9}',
				400,
				"BAD_REQUEST"
			],
			[
				"a trailing comma",
				'{"year":2026,"month":9,}',
				400,
				"BAD_REQUEST"
			],
			["single quotes", "{'year':2026,'month':9}", 400, "BAD_REQUEST"],
			[
				"a minus zero month",
				'{"year":2026,"month":-0}',
				422,
				"VALIDATION_FAILED"
			]
		])(
			"answers %s, sent as %s, with %s %s and stores nothing",
			async (_, rawBody, status, code) => {
				const { user, authorization } = await createUserWithSession();

				const response = await api()
					.post(PERIODS_PATH)
					.set("Authorization", authorization)
					.set("Content-Type", "application/json")
					.send(rawBody);

				expectError(response, status, code);
				expect(await periodsOf(user.id)).toEqual([]);
			}
		);

		it("reads 2026.0 and 9.0 as the integers they are", async () => {
			const { user, authorization } = await createUserWithSession();

			const response = await api()
				.post(PERIODS_PATH)
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send('{"year":2026.0,"month":9.0}');

			expect(response.status).toBe(201);
			expect(response.body).toMatchObject({ year: 2026, month: 9 });
			expect(await periodsOf(user.id)).toHaveLength(1);
		});

		it("answers 422 for an empty body without content type", async () => {
			const { user, authorization } = await createUserWithSession();

			const response = await api()
				.post(PERIODS_PATH)
				.set("Authorization", authorization);

			expectValidationError(response, ["year", "month"]);
			expect(await periodsOf(user.id)).toEqual([]);
		});

		it("answers 413 for a body over the size limit and stores nothing", async () => {
			const { user, authorization } = await createUserWithSession();

			const response = await create(authorization, {
				year: 2026,
				month: 9,
				note: "a".repeat(200_000)
			});

			expectError(response, 413, "PAYLOAD_TOO_LARGE");
			expect(await periodsOf(user.id)).toEqual([]);
		});

		it("answers 422 for an undeclared __proto__ field, like for any other field the DTO does not declare", async () => {
			const { user, authorization } = await createUserWithSession();

			const response = await api()
				.post(PERIODS_PATH)
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send('{"year":2026,"month":9,"__proto__":{"userId":"x"}}');

			expectError(response, 422, "VALIDATION_FAILED");
			expect(await periodsOf(user.id)).toEqual([]);
		});
	});

	describe("manipulated urls", () => {
		it("ignores a userId in the query string and creates the month for the user of the token", async () => {
			const { user, authorization } = await createUserWithSession();
			const { user: otherUser } = await createUserWithSession();

			const response = await api()
				.post(PERIODS_PATH)
				.query({ userId: otherUser.id })
				.set("Authorization", authorization)
				.send({ year: 2026, month: 9 });

			expect(response.status).toBe(201);
			expect(await periodsOf(user.id)).toHaveLength(1);
			expect(await periodsOf(otherUser.id)).toEqual([]);
		});

		it("creates the month with a trailing slash", async () => {
			const { user, authorization } = await createUserWithSession();

			const response = await api()
				.post(`${PERIODS_PATH}/`)
				.set("Authorization", authorization)
				.send({ year: 2026, month: 9 });

			expect(response.status).toBe(201);
			expect(await periodsOf(user.id)).toHaveLength(1);
		});
	});

	describe("sessions that changed meanwhile", () => {
		it("rejects the token of a user deactivated meanwhile and stores nothing", async () => {
			const { user, authorization } = await createUserWithSession();
			await usersRepository().softDelete(user.id);

			const response = await create(authorization, {
				year: 2026,
				month: 9
			});

			expectError(response, 401, "UNAUTHORIZED");
			expect(await countOf(Period)).toBe(0);
		});

		it("creates the month after the admin role is removed meanwhile", async () => {
			const { user, authorization } = await createUserWithSession({
				isAdmin: true
			});
			await usersRepository().update(user.id, { isAdmin: false });

			const response = await create(authorization, {
				year: 2026,
				month: 9
			});

			expect(response.status).toBe(201);
			expect(await periodsOf(user.id)).toHaveLength(1);
		});

		it("creates the month with the same token after the password is reset meanwhile", async () => {
			const { user, authorization } = await createUserWithSession();
			await usersRepository().update(user.id, {
				password: "$2b$04$another-not-real-hash"
			});

			const response = await create(authorization, {
				year: 2026,
				month: 9
			});

			expect(response.status).toBe(201);
			expect(await periodsOf(user.id)).toHaveLength(1);
		});
	});
});

describe("POST /v1/periods keeping the order of the month", () => {
	const SAME_INSTANT = new Date("2026-09-01T12:00:00.000Z");
	const EARLIER_INSTANT = new Date("2026-09-01T11:00:00.000Z");

	function idEndingIn(sequence: number): string {
		return `00000000-0000-4000-8000-${sequence.toString(16).padStart(12, "0")}`;
	}

	async function seedTiedMonth() {
		const { user, authorization } = await createUserWithSession();
		const period = await createPeriod(user.id, 2026, 9);
		const tiedSection = async (sequence: number, code: string) =>
			await createSection(period.id, {
				id: idEndingIn(sequence),
				code,
				sortOrder: 0,
				createdAt: SAME_INSTANT
			});
		const hogar = await tiedSection(3, "hogar");
		await tiedSection(1, "sueldo");
		await tiedSection(4, "ahorro");
		await tiedSection(2, "deudas");
		await createSection(period.id, {
			id: idEndingIn(9),
			code: "primera",
			sortOrder: 0,
			createdAt: EARLIER_INSTANT
		});

		const tiedRow = async (
			sequence: number,
			description: string,
			createdAt: Date = SAME_INSTANT
		) => {
			const series = await createSeries(user.id);
			await createTransaction(hogar.id, {
				id: idEndingIn(sequence),
				seriesId: series.id,
				description,
				sortOrder: 0,
				createdAt
			});
		};
		await tiedRow(15, "Gas");
		await tiedRow(11, "Luz");
		await tiedRow(14, "Internet");
		await tiedRow(12, "Agua");
		await tiedRow(13, "Arriendo");
		await tiedRow(19, "Condominio", EARLIER_INSTANT);

		return { authorization };
	}

	async function listed<Body>(
		authorization: string,
		month: number,
		resource: "sections" | "transactions"
	): Promise<Body[]> {
		const response = await api()
			.get(`${PERIODS_PATH}/2026/${month}/${resource}`)
			.set("Authorization", authorization);
		expect(response.status).toBe(200);

		return response.body as Body[];
	}

	async function orderOfMonth(authorization: string, month: number) {
		const sections = await listed<{ code: string }>(
			authorization,
			month,
			"sections"
		);
		const rows = await listed<{ description: string }>(
			authorization,
			month,
			"transactions"
		);

		return {
			sections: sections.map(({ code }) => code),
			rows: rows.map(({ description }) => description)
		};
	}

	async function positionsOfMonth(authorization: string, month: number) {
		const sections = await listed<{ sortOrder: number }>(
			authorization,
			month,
			"sections"
		);
		const rows = await listed<{ sortOrder: number }>(
			authorization,
			month,
			"transactions"
		);

		return {
			sections: sections.map(({ sortOrder }) => sortOrder),
			rows: rows.map(({ sortOrder }) => sortOrder)
		};
	}

	const TIED_ORDER = {
		sections: ["primera", "sueldo", "deudas", "hogar", "ahorro"],
		rows: ["Condominio", "Luz", "Agua", "Arriendo", "Internet", "Gas"]
	};

	it("copies a month with tied sections and rows in the same order, numbered from zero", async () => {
		const { authorization } = await seedTiedMonth();
		await expect(orderOfMonth(authorization, 9)).resolves.toEqual(
			TIED_ORDER
		);

		const response = await create(authorization, {
			year: 2026,
			month: 10
		});

		expect(response.status).toBe(201);
		await expect(orderOfMonth(authorization, 10)).resolves.toEqual(
			TIED_ORDER
		);
		await expect(positionsOfMonth(authorization, 10)).resolves.toEqual({
			sections: [0, 1, 2, 3, 4],
			rows: [0, 1, 2, 3, 4, 5]
		});
	});

	it("keeps the order through a chain of three months", async () => {
		const { authorization } = await seedTiedMonth();

		for (const month of [10, 11, 12]) {
			const response = await create(authorization, { year: 2026, month });
			expect(response.status).toBe(201);
			await expect(orderOfMonth(authorization, month)).resolves.toEqual(
				TIED_ORDER
			);
		}
	});

	it("numbers the copied rows from zero in each section", async () => {
		const { user, authorization } = await createUserWithSession();
		const period = await createPeriod(user.id, 2026, 9);
		const hogar = await createSection(period.id, {
			code: "hogar",
			sortOrder: 0
		});
		const deudas = await createSection(period.id, {
			code: "deudas",
			sortOrder: 1
		});
		for (const [section, description, sortOrder] of [
			[hogar, "Luz", 8],
			[deudas, "Cuota", 5],
			[hogar, "Arriendo", 2]
		] as const) {
			const series = await createSeries(user.id);
			await createTransaction(section.id, {
				seriesId: series.id,
				description,
				sortOrder
			});
		}

		await create(authorization, { year: 2026, month: 10 });

		const rows = await listed<{ description: string; sortOrder: number }>(
			authorization,
			10,
			"transactions"
		);
		expect(
			rows
				.map(({ description, sortOrder }) => [description, sortOrder])
				.sort()
		).toEqual([
			["Arriendo", 0],
			["Cuota", 0],
			["Luz", 1]
		]);
	});
});

describe("GET /v1/periods/:year/:month/summary", () => {
	describe("summary", () => {
		it("answers the summary of the month with its exact shape", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			const sections = await seedSpreadsheetMonth(period.id);

			const response = await summarize(authorization, 2026, 9);

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				sections: [
					summaryOf(sections.sueldo, 3_278_656, 3_278_656, {
						rowCount: 1,
						paidCount: 1,
						percentOfIncome: 100
					}),
					summaryOf(sections.hogar, 1_305_990, 607_995, {
						rowCount: 3,
						paidCount: 1,
						percentOfIncome: 18.5
					}),
					summaryOf(sections.servicios, 45_990, 45_990, {
						rowCount: 1,
						percentOfIncome: 1.4
					}),
					summaryOf(sections.reembolsos, 80_000, 80_000, {
						rowCount: 1,
						percentOfIncome: 2.4
					}),
					summaryOf(sections.ahorro, 0, 0, { percentOfIncome: 0 })
				],
				income: 3_278_656,
				expenses: 607_995,
				balance: 2_670_661,
				pendingExpenses: 507_995,
				balancePercentOfIncome: 81.5
			});
		});

		it("publishes only the fields of the summary and of each section", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			await seedSpreadsheetMonth(period.id);

			const response = await summarize(authorization, 2026, 9);

			expect(response.status).toBe(200);
			expect(keysOf(response.body)).toEqual(SUMMARY_KEYS);
			for (const section of (response.body as SummaryBody).sections)
				expect(keysOf(section)).toEqual(SECTION_SUMMARY_KEYS);
		});

		it("adds up each section like the rows listed for the month", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			await seedSpreadsheetMonth(period.id);

			const response = await summarize(authorization, 2026, 9);

			expect(response.body).toEqual(
				await expectedSummary(authorization, 2026, 9)
			);
		});

		it("lists the sections in the order of the sections of the month", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			for (const sortOrder of [3, 1, 4, 0, 2])
				await createSection(period.id, { sortOrder });

			const response = await summarize(authorization, 2026, 9);
			const listed = await api()
				.get(`${PERIODS_PATH}/2026/9/sections`)
				.set("Authorization", authorization);

			expect(response.status).toBe(200);
			expect(idsOf((response.body as SummaryBody).sections)).toEqual(
				idsOf(listed.body as { id: string }[])
			);
		});

		it("answers a month without sections with an empty list and zeros", async () => {
			const { user, authorization } = await createUserWithSession();
			await createPeriod(user.id, 2026, 9);

			const response = await summarize(authorization, 2026, 9);

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				sections: [],
				income: 0,
				expenses: 0,
				balance: 0,
				pendingExpenses: 0,
				balancePercentOfIncome: null
			});
		});

		it("answers sections without rows with zeros", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			const income = await createSection(period.id, {
				type: "income",
				sortOrder: 0
			});
			const expense = await createSection(period.id, { sortOrder: 1 });

			const response = await summarize(authorization, 2026, 9);

			expect(response.body).toEqual({
				sections: [summaryOf(income, 0, 0), summaryOf(expense, 0, 0)],
				income: 0,
				expenses: 0,
				balance: 0,
				pendingExpenses: 0,
				balancePercentOfIncome: null
			});
		});

		it("adds negative amounts and answers a negative balance", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			const income = await createSection(period.id, {
				type: "income",
				sortOrder: 0
			});
			const expense = await createSection(period.id, {
				sortOrder: 1,
				shareType: "percent",
				shareValue: 50
			});
			await createTransaction(income.id, { amount: -40_000 });
			await createTransaction(expense.id, { amount: 25_001 });
			await createTransaction(expense.id, { amount: -5 });

			const response = await summarize(authorization, 2026, 9);

			expect(response.body).toEqual({
				sections: [
					summaryOf(income, -40_000, -40_000, { rowCount: 1 }),
					summaryOf(expense, 24_996, 12_498, { rowCount: 2 })
				],
				income: -40_000,
				expenses: 12_498,
				balance: -52_498,
				pendingExpenses: 12_498,
				balancePercentOfIncome: null
			});
		});

		it("does not count the rows of another month of the same user", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			const nextPeriod = await createPeriod(user.id, 2026, 10);
			const section = await createSection(period.id, { code: "hogar" });
			const nextSection = await createSection(nextPeriod.id, {
				code: "hogar"
			});
			await createTransaction(section.id, { amount: 10_000 });
			await createTransaction(nextSection.id, { amount: 99_000 });

			const response = await summarize(authorization, 2026, 9);

			expect(response.body).toEqual({
				sections: [summaryOf(section, 10_000, 10_000, { rowCount: 1 })],
				income: 0,
				expenses: 10_000,
				balance: -10_000,
				pendingExpenses: 10_000,
				balancePercentOfIncome: null
			});
		});

		it("answers the summary of the own month to an admin", async () => {
			const { user, authorization } = await createUserWithSession({
				isAdmin: true
			});
			const period = await createPeriod(user.id, 2026, 9);
			const section = await createSection(period.id);
			await createTransaction(section.id, { amount: 1_000 });

			const response = await summarize(authorization, 2026, 9);

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				sections: [summaryOf(section, 1_000, 1_000, { rowCount: 1 })],
				income: 0,
				expenses: 1_000,
				balance: -1_000,
				pendingExpenses: 1_000,
				balancePercentOfIncome: null
			});
		});

		it("accepts a month with a leading zero", async () => {
			const { user, authorization } = await createUserWithSession();
			await createPeriod(user.id, 2026, 9);

			const response = await summarize(authorization, 2026, "09");

			expect(response.status).toBe(200);
		});

		it.each([
			[MIN_YEAR, MIN_MONTH],
			[MAX_YEAR, MAX_MONTH]
		])("answers the boundary month %s-%s", async (year, month) => {
			const { user, authorization } = await createUserWithSession();
			await createPeriod(user.id, year, month);

			const response = await summarize(authorization, year, month);

			expect(response.status).toBe(200);
		});
	});

	describe("row counts and percent of the income", () => {
		it("counts rows and paid rows, with a row with items counted once", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			const section = await createSection(period.id);
			const withItems = await createTransaction(section.id, {
				amount: 30_000,
				paid: true,
				paidAt: new Date("2026-09-05T15:00:00Z")
			});
			await createTransactionItem(withItems.id, { amount: 10_000 });
			await createTransactionItem(withItems.id, { amount: 20_000 });
			await createTransaction(section.id, { amount: 5_000 });
			await createTransaction(section.id, { amount: 7_000 });

			const response = await summarize(authorization, 2026, 9);

			expect(response.status).toBe(200);
			expect((response.body as SummaryBody).sections[0]).toMatchObject({
				rowCount: 3,
				paidCount: 1
			});
		});

		it("counts the rows of its own month only", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			const nextPeriod = await createPeriod(user.id, 2026, 10);
			const section = await createSection(period.id, { code: "hogar" });
			const nextSection = await createSection(nextPeriod.id, {
				code: "hogar"
			});
			await createTransaction(section.id);
			await createTransaction(nextSection.id);
			await createTransaction(nextSection.id);

			const response = await summarize(authorization, 2026, 9);

			expect((response.body as SummaryBody).sections[0]).toMatchObject({
				rowCount: 1,
				paidCount: 0
			});
		});

		it.each([
			["below the half", 729, 18.2],
			["exactly at the half", 730, 18.3],
			["above the half", 731, 18.3]
		])("rounds a share %s to one decimal", async (_, amount, expected) => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			const income = await createSection(period.id, {
				type: "income",
				sortOrder: 0
			});
			const expense = await createSection(period.id, {
				sortOrder: 1,
				countsInTotal: false
			});
			await createTransaction(income.id, { amount: 4_000 });
			await createTransaction(expense.id, { amount });

			const response = await summarize(authorization, 2026, 9);

			expect(
				(response.body as SummaryBody).sections[1].percentOfIncome
			).toBe(expected);
		});

		it.each([
			["below the half", -729, -18.2],
			["exactly at the half", -730, -18.3],
			["above the half", -731, -18.3]
		])(
			"rounds a negative share %s away from zero",
			async (_, amount, expected) => {
				const { user, authorization } = await createUserWithSession();
				const period = await createPeriod(user.id, 2026, 9);
				const income = await createSection(period.id, {
					type: "income",
					sortOrder: 0
				});
				const expense = await createSection(period.id, {
					sortOrder: 1,
					countsInTotal: false
				});
				await createTransaction(income.id, { amount: 4_000 });
				await createTransaction(expense.id, { amount });

				const response = await summarize(authorization, 2026, 9);

				expect(
					(response.body as SummaryBody).sections[1].percentOfIncome
				).toBe(expected);
			}
		);

		it("answers the percent of the sections that do not count in the total and of the balance", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			const income = await createSection(period.id, {
				type: "income",
				sortOrder: 0
			});
			const refunds = await createSection(period.id, {
				type: "income",
				sortOrder: 1,
				countsInTotal: false
			});
			const expense = await createSection(period.id, { sortOrder: 2 });
			await createTransaction(income.id, { amount: 4_000 });
			await createTransaction(refunds.id, { amount: 1_000 });
			await createTransaction(expense.id, { amount: 4_730 });

			const response = await summarize(authorization, 2026, 9);

			expect(response.body).toEqual({
				sections: [
					summaryOf(income, 4_000, 4_000, {
						rowCount: 1,
						percentOfIncome: 100
					}),
					summaryOf(refunds, 1_000, 1_000, {
						rowCount: 1,
						percentOfIncome: 25
					}),
					summaryOf(expense, 4_730, 4_730, {
						rowCount: 1,
						percentOfIncome: 118.3
					})
				],
				income: 4_000,
				expenses: 4_730,
				balance: -730,
				pendingExpenses: 4_730,
				balancePercentOfIncome: -18.3
			});
		});

		it.each([
			["zero", 0],
			["negative", -500]
		])(
			"answers null for every percent when the income is %s",
			async (_, amount) => {
				const { user, authorization } = await createUserWithSession();
				const period = await createPeriod(user.id, 2026, 9);
				const income = await createSection(period.id, {
					type: "income",
					sortOrder: 0
				});
				const expense = await createSection(period.id, {
					sortOrder: 1
				});
				await createTransaction(income.id, { amount });
				await createTransaction(expense.id, { amount: 1_000 });

				const response = await summarize(authorization, 2026, 9);

				expect(response.status).toBe(200);
				const body = response.body as SummaryBody;
				expect(body.income).toBe(amount);
				expect(
					body.sections.map(({ percentOfIncome }) => percentOfIncome)
				).toEqual([null, null]);
				expect(body.balancePercentOfIncome).toBeNull();
			}
		);
	});

	describe("pending expenses", () => {
		it("adds my share of the unpaid rows of the expense sections that count in the total", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			const income = await createSection(period.id, {
				type: "income",
				sortOrder: 0
			});
			const outOfTotal = await createSection(period.id, {
				sortOrder: 1,
				countsInTotal: false
			});
			const home = await createSection(period.id, {
				sortOrder: 2,
				shareType: "percent",
				shareValue: 50
			});
			await createTransaction(income.id, { amount: 1_000_000 });
			await createTransaction(outOfTotal.id, { amount: 9_000 });
			await createTransaction(home.id, {
				amount: 300_000,
				paid: true,
				paidAt: new Date("2026-09-05T15:00:00Z")
			});
			await createTransaction(home.id, { amount: 200_000 });
			await createTransaction(home.id, { amount: 50_001 });

			const response = await summarize(authorization, 2026, 9);

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				expenses: 275_001,
				pendingExpenses: 125_001
			});
		});

		it("is zero when every expense row is paid", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			const section = await createSection(period.id);
			await createTransaction(section.id, {
				amount: 1_000,
				paid: true,
				paidAt: new Date("2026-09-05T15:00:00Z")
			});

			const response = await summarize(authorization, 2026, 9);

			expect(response.body).toMatchObject({
				expenses: 1_000,
				pendingExpenses: 0
			});
		});

		it("takes the share of the items of a row with items", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			const section = await createSection(period.id);
			const row = await createTransaction(section.id, { amount: 55_990 });
			await createTransactionItem(row.id, {
				amount: 45_990,
				shareType: "percent",
				shareValue: 50
			});
			await createTransactionItem(row.id, { amount: 10_000 });

			const response = await summarize(authorization, 2026, 9);

			expect(response.body).toMatchObject({
				pendingExpenses: 32_995
			});
		});
	});

	describe("range", () => {
		it("answers a section whose total is exactly the largest safe integer", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			const section = await createSection(period.id, {
				countsInTotal: false
			});
			await createTransaction(section.id, {
				amount: Number.MAX_SAFE_INTEGER - 1
			});
			await createTransaction(section.id, { amount: 1 });

			const response = await summarize(authorization, 2026, 9);

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				sections: [
					summaryOf(
						section,
						Number.MAX_SAFE_INTEGER,
						Number.MAX_SAFE_INTEGER,
						{ rowCount: 2 }
					)
				],
				income: 0,
				expenses: 0,
				balance: 0,
				pendingExpenses: 0,
				balancePercentOfIncome: null
			});
		});

		it.each([
			["above", 1],
			["below", -1]
		])(
			"answers 422 SUMMARY_OUT_OF_RANGE for a section past the limit %s zero",
			async (_, sign) => {
				const { user, authorization } = await createUserWithSession();
				const period = await createPeriod(user.id, 2026, 9);
				const section = await createSection(period.id, {
					countsInTotal: false
				});
				await createTransaction(section.id, {
					amount: sign * Number.MAX_SAFE_INTEGER
				});
				await createTransaction(section.id, { amount: sign });

				const response = await summarize(authorization, 2026, 9);

				expectError(response, 422, "SUMMARY_OUT_OF_RANGE");
				expect((response.body as { message: string }).message).toBe(
					"A total in the month summary is out of the allowed range"
				);
			}
		);

		it.each([
			["above", 1],
			["below", -1]
		])(
			"answers 422 SUMMARY_OUT_OF_RANGE for pending expenses past the limit %s zero when the expenses are within it",
			async (_, sign) => {
				const { user, authorization } = await createUserWithSession();
				const period = await createPeriod(user.id, 2026, 9);
				const section = await createSection(period.id);
				await createTransaction(section.id, {
					amount: sign * Number.MAX_SAFE_INTEGER
				});
				await createTransaction(section.id, { amount: sign });
				await createTransaction(section.id, {
					amount: -sign,
					paid: true,
					paidAt: new Date("2026-09-05T15:00:00Z")
				});

				const response = await summarize(authorization, 2026, 9);

				expectError(response, 422, "SUMMARY_OUT_OF_RANGE");
			}
		);

		it("answers 422 SUMMARY_OUT_OF_RANGE for income past the limit made of sections within it", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			const sueldo = await createSection(period.id, { type: "income" });
			const bono = await createSection(period.id, { type: "income" });
			await createTransaction(sueldo.id, {
				amount: Number.MAX_SAFE_INTEGER
			});
			await createTransaction(bono.id, { amount: 1 });

			const response = await summarize(authorization, 2026, 9);

			expectError(response, 422, "SUMMARY_OUT_OF_RANGE");
		});

		it("answers 422 SUMMARY_OUT_OF_RANGE for a balance past the limit", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			const sueldo = await createSection(period.id, { type: "income" });
			const deuda = await createSection(period.id);
			await createTransaction(sueldo.id, {
				amount: Number.MAX_SAFE_INTEGER
			});
			await createTransaction(deuda.id, { amount: -1 });

			const response = await summarize(authorization, 2026, 9);

			expectError(response, 422, "SUMMARY_OUT_OF_RANGE");
		});

		it("answers the month again once the rows go back into range", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			const section = await createSection(period.id);
			await createTransaction(section.id, {
				amount: Number.MAX_SAFE_INTEGER
			});
			const extra = await createTransaction(section.id, { amount: 1 });
			expectError(
				await summarize(authorization, 2026, 9),
				422,
				"SUMMARY_OUT_OF_RANGE"
			);

			const deleted = await api()
				.delete(`${PERIODS_PATH}/2026/9/transactions/${extra.id}`)
				.set("Authorization", authorization);
			const response = await summarize(authorization, 2026, 9);

			expect(deleted.status).toBe(204);
			expect(response.status).toBe(200);
			expect((response.body as SummaryBody).expenses).toBe(
				Number.MAX_SAFE_INTEGER
			);
		});
	});

	describe("session and ownership", () => {
		it("rejects a request without a session", async () => {
			const response = await api().get(summaryPath(2026, 9));

			expectError(response, 401, "UNAUTHORIZED");
		});

		it("rejects a garbage token", async () => {
			const response = await summarize("Bearer garbage", 2026, 9);

			expectError(response, 401, "UNAUTHORIZED");
		});

		it("rejects the token of a deleted user", async () => {
			const { user } = await createUserWithSession();
			const authorization = bearer(await signAccessToken(user.id));
			await testApp().get(DataSource).getRepository(User).delete(user.id);

			const response = await summarize(authorization, 2026, 9);

			expectError(response, 401, "UNAUTHORIZED");
		});

		it("rejects the token of a user deactivated meanwhile", async () => {
			const { user, authorization } = await createUserWithSession();
			await createPeriod(user.id, 2026, 9);
			await usersRepository().softDelete(user.id);

			const response = await summarize(authorization, 2026, 9);

			expectError(response, 401, "UNAUTHORIZED");
		});

		it("answers 404 when the month does not exist", async () => {
			const { authorization } = await createUserWithSession();

			const response = await summarize(authorization, 2026, 9);

			expectError(response, 404, "PERIOD_NOT_FOUND");
		});

		it("answers 404 for the month of another user, as if it did not exist", async () => {
			const { user } = await createUserWithSession();
			const { authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			const section = await createSection(period.id);
			await createTransaction(section.id);

			const response = await summarize(authorization, 2026, 9);

			expectError(response, 404, "PERIOD_NOT_FOUND");
		});

		it("answers 404 to an admin for the month of another user", async () => {
			const { user } = await createUserWithSession();
			const { authorization } = await createUserWithSession({
				isAdmin: true
			});
			await createPeriod(user.id, 2026, 9);

			const response = await summarize(authorization, 2026, 9);

			expectError(response, 404, "PERIOD_NOT_FOUND");
		});

		it("ignores a userId in the query string and answers the month of the token", async () => {
			const { user, authorization } = await createUserWithSession();
			const { user: otherUser } = await createUserWithSession();
			await createPeriod(user.id, 2026, 9);
			const otherPeriod = await createPeriod(otherUser.id, 2026, 9);
			const otherSection = await createSection(otherPeriod.id);
			await createTransaction(otherSection.id);

			const response = await api()
				.get(summaryPath(2026, 9))
				.query({ userId: otherUser.id })
				.set("Authorization", authorization);

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				sections: [],
				income: 0,
				expenses: 0,
				balance: 0,
				pendingExpenses: 0,
				balancePercentOfIncome: null
			});
		});
	});

	describe("params", () => {
		it.each([
			["a year below the minimum", MIN_YEAR - 1, 6],
			["a year above the maximum", MAX_YEAR + 1, 6],
			["a month of zero", 2026, MIN_MONTH - 1],
			["a month above twelve", 2026, MAX_MONTH + 1],
			["a negative month", 2026, -1],
			["a negative year", -2026, 6],
			["an enormous year", "100000000000000000000", 6]
		])("answers 400 INVALID_PERIOD for %s", async (_, year, month) => {
			const { authorization } = await createUserWithSession();

			const response = await summarize(authorization, year, month);

			expectError(response, 400, "INVALID_PERIOD");
		});

		it.each([
			["a year with letters", "abc", "6"],
			["a month with letters", "2026", "abc"],
			["a decimal month", "2026", "9.5"],
			["a decimal year", "2026.5", "9"],
			["a hexadecimal month", "2026", "0x9"],
			["a month in exponent notation", "2026", "9e0"],
			["a month with a trailing text", "2026", "9abc"]
		])("answers 400 BAD_REQUEST for %s", async (_, year, month) => {
			const { authorization } = await createUserWithSession();

			const response = await summarize(authorization, year, month);

			expectError(response, 400, "BAD_REQUEST");
		});
	});

	describe("an erratic user", () => {
		it("answers the same summary to a double click", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			await seedSpreadsheetMonth(period.id);

			const responses = await Promise.all([
				summarize(authorization, 2026, 9),
				summarize(authorization, 2026, 9)
			]);

			expect(responses.map(({ status }) => status)).toEqual([200, 200]);
			expect(responses[0].body).toEqual(responses[1].body);
		});

		it("counts each row once in a single section while rows move between sections", async () => {
			const { authorization, sections, rows } = await seedMovingMonth();
			const allRows = rows.reduce((mask, row) => mask | row.bit, 0);
			let round = 0;

			for (const moves of MOVE_ROUNDS) {
				round++;
				const responses = await Promise.all([
					summarize(authorization, 2026, 9),
					...moves.map((target, index) =>
						moveRow(
							authorization,
							rows[index].id,
							sections[target].id
						)
					),
					summarize(authorization, 2026, 9),
					summarize(authorization, 2026, 9)
				]);
				const summaries = [
					responses[0],
					...responses.slice(1 + moves.length)
				];
				const patches = responses.slice(1, 1 + moves.length);

				for (const patch of patches) expect(patch.status).toBe(200);
				for (const response of summaries) {
					expect(response.status).toBe(200);
					const summary = response.body as SummaryBody;
					expectSelfConsistentSummary(summary);
					expect(idsOf(summary.sections)).toEqual(idsOf(sections));
					const masks = summary.sections.map(
						({ total }) => total / MOVING_UNIT
					);
					expect({ round, masks: overlapOf(masks) }).toEqual({
						round,
						masks: 0
					});
					expect(masks.reduce((mask, bits) => mask | bits, 0)).toBe(
						allRows
					);
					for (const section of summary.sections)
						expect(section.myShare).toBe(section.total / 2);
				}
			}

			expect((await summarize(authorization, 2026, 9)).body).toEqual(
				await expectedSummary(authorization, 2026, 9)
			);
		});

		it("answers a consistent summary while rows and items are edited", async () => {
			const { authorization, sections, rows } = await seedMovingMonth();

			const responses = await Promise.all([
				summarize(authorization, 2026, 9),
				api()
					.patch(`${PERIODS_PATH}/2026/9/transactions/${rows[0].id}`)
					.set("Authorization", authorization)
					.send({
						amount: 777_777,
						shareType: null,
						shareValue: null
					}),
				summarize(authorization, 2026, 9),
				api()
					.post(
						`${PERIODS_PATH}/2026/9/transactions/${rows[1].id}/items`
					)
					.set("Authorization", authorization)
					.send({
						description: "Pan amasado 🍞",
						amount: 3_333,
						date: "2026-09-15",
						shareType: "percent",
						shareValue: 50
					}),
				api()
					.delete(`${PERIODS_PATH}/2026/9/transactions/${rows[2].id}`)
					.set("Authorization", authorization),
				api()
					.post(`${PERIODS_PATH}/2026/9/transactions`)
					.set("Authorization", authorization)
					.send({
						sectionId: sections[3].id,
						description: "Bono",
						amount: 123_457
					}),
				moveRow(authorization, rows[3].id, sections[2].id),
				summarize(authorization, 2026, 9)
			]);

			expect(responses.map(({ status }) => status)).toEqual([
				200, 200, 200, 201, 204, 201, 200, 200
			]);
			for (const response of [responses[0], responses[2], responses[7]])
				expectSelfConsistentSummary(response.body as SummaryBody);
			expect((await summarize(authorization, 2026, 9)).body).toEqual(
				await expectedSummary(authorization, 2026, 9)
			);
		});

		it("answers the complete summary or 404 while the month is deleted", async () => {
			const { user, authorization } = await createUserWithSession();
			const period = await createPeriod(user.id, 2026, 9);
			await seedSpreadsheetMonth(period.id);
			const complete = await expectedSummary(authorization, 2026, 9);
			expect(complete.sections).toHaveLength(5);

			const [first, deleted, ...others] = await Promise.all([
				summarize(authorization, 2026, 9),
				api()
					.delete(`${PERIODS_PATH}/2026/9`)
					.set("Authorization", authorization),
				summarize(authorization, 2026, 9),
				summarize(authorization, 2026, 9),
				summarize(authorization, 2026, 9)
			]);

			expect(deleted.status).toBe(204);
			for (const response of [first, ...others]) {
				expect([200, 404]).toContain(response.status);
				if (response.status === 404)
					expectError(response, 404, "PERIOD_NOT_FOUND");
				else expect(response.body).toEqual(complete);
			}
			expectError(
				await summarize(authorization, 2026, 9),
				404,
				"PERIOD_NOT_FOUND"
			);
		});
	});
});

describe("POST /v1/periods carrying the series", () => {
	it("carries an open recurring row into the new month, unpaid, without items and in the copied section with the same code", async () => {
		const { user, authorization } = await createUserWithSession();
		const august = await createPeriod(user.id, 2026, 8);
		const hogar = await createSection(august.id, { code: "hogar" });
		const series = await createSeries(user.id);
		const row = await createTransaction(hogar.id, {
			seriesId: series.id,
			description: "Arriendo",
			amount: 950_000,
			shareType: "fixed",
			shareValue: 400_000,
			sortOrder: 3,
			notes: "Depto de Providencia",
			paid: true,
			paidAt: new Date("2026-08-05T15:00:00.000Z")
		});
		await createTransactionItem(row.id);

		const response = await create(authorization, { year: 2026, month: 9 });

		expect(response.status).toBe(201);
		expect(keysOf(response.body)).toEqual(PERIOD_KEYS);
		const [september] = await sectionsOfMonth(user.id, 2026, 9);
		const rows = await storedSeriesRows(series.id);
		expect(rows).toHaveLength(2);
		expect(rows[1]).toEqual({
			id: expect.any(String) as string,
			year: 2026,
			month: 9,
			sectionId: september.id,
			code: "hogar",
			description: "Arriendo",
			amount: 950_000,
			shareType: "fixed",
			shareValue: 400_000,
			sortOrder: 0,
			notes: "Depto de Providencia",
			paid: false,
			paidAt: null,
			installmentNumber: null,
			items: 0
		});
		expect((await seriesById(series.id))?.endedAt).toBeNull();
		await expectSeriesInvariants();
	});

	it("advances an installment one number and closes the series with the last one", async () => {
		const { user, authorization } = await createUserWithSession();
		const { series } = await seedSeriesRow(user.id, 2026, 8, {
			kind: "installment",
			installmentTotal: 3,
			installmentNumber: 2
		});

		expect(
			(await create(authorization, { year: 2026, month: 9 })).status
		).toBe(201);
		expect(
			(await create(authorization, { year: 2026, month: 10 })).status
		).toBe(201);

		expect(
			(await storedSeriesRows(series.id)).map(
				({ month, installmentNumber }) => [month, installmentNumber]
			)
		).toEqual([
			[8, 2],
			[9, 3]
		]);
		expect((await seriesById(series.id))?.endedAt).toBeInstanceOf(Date);
		await expectSeriesInvariants();
	});

	it("goes on from an installment that started in the middle, 7 of 8, and stops after the 8th", async () => {
		const { user, authorization } = await createUserWithSession();
		const { series } = await seedSeriesRow(user.id, 2026, 8, {
			kind: "installment",
			installmentTotal: 8,
			installmentNumber: 7
		});

		await create(authorization, { year: 2026, month: 9 });
		await create(authorization, { year: 2026, month: 10 });

		expect(
			(await storedSeriesRows(series.id)).map(
				({ month, installmentNumber }) => [month, installmentNumber]
			)
		).toEqual([
			[8, 7],
			[9, 8]
		]);
		expect((await seriesById(series.id))?.endedAt).toBeInstanceOf(Date);
	});

	it("counts the installment across the change of year", async () => {
		const { user, authorization } = await createUserWithSession();
		const { series } = await seedSeriesRow(user.id, 2026, 12, {
			kind: "installment",
			installmentTotal: 12,
			installmentNumber: 4
		});

		await create(authorization, { year: 2027, month: 1 });

		expect(
			(await storedSeriesRows(series.id)).map(
				({ year, month, installmentNumber }) => [
					year,
					month,
					installmentNumber
				]
			)
		).toEqual([
			[2026, 12, 4],
			[2027, 1, 5]
		]);
	});

	it("fills an intermediate month of an installment that has rows after it", async () => {
		const { user, authorization } = await createUserWithSession();
		const { series } = await seedSeriesRow(user.id, 2026, 8, {
			kind: "installment",
			installmentTotal: 8,
			installmentNumber: 5
		});
		await seedRowInMonth(user.id, series.id, 2026, 10, 7);

		await create(authorization, { year: 2026, month: 9 });

		expect(
			(await storedSeriesRows(series.id)).map(
				({ month, installmentNumber }) => [month, installmentNumber]
			)
		).toEqual([
			[8, 5],
			[9, 6],
			[10, 7]
		]);
	});

	it("fills an intermediate month of an ended recurring series that has rows after it", async () => {
		const { user, authorization } = await createUserWithSession();
		const { series } = await seedSeriesRow(user.id, 2026, 8, {
			endedAt: new Date("2026-10-15T12:00:00.000Z")
		});
		await seedRowInMonth(user.id, series.id, 2026, 10, null);

		await create(authorization, { year: 2026, month: 9 });

		expect(await seriesMonths(series.id)).toEqual([
			"2026-08",
			"2026-09",
			"2026-10"
		]);
	});

	it("keeps the series going after a row deleted only in one month, skipping its number", async () => {
		const { user, authorization } = await createUserWithSession();
		const { series } = await seedSeriesRow(user.id, 2026, 7, {
			kind: "installment",
			installmentTotal: 12,
			installmentNumber: 1
		});
		const augustRow = await seedRowInMonth(user.id, series.id, 2026, 8, 2);
		const deleted = await api()
			.delete(`/v1/periods/2026/8/transactions/${augustRow.id}`)
			.query({ scope: "this" })
			.set("Authorization", authorization);

		await create(authorization, { year: 2026, month: 9 });

		expect(deleted.status).toBe(204);
		expect(
			(await storedSeriesRows(series.id)).map(
				({ month, installmentNumber, description }) => [
					month,
					installmentNumber,
					description
				]
			)
		).toEqual([
			[7, 1, "Compra en cuotas"],
			[9, 3, "Compra en cuotas"]
		]);
		expect((await seriesById(series.id))?.endedAt).toBeNull();
	});

	it("copies the most recent row before the new month, not an older one", async () => {
		const { user, authorization } = await createUserWithSession();
		const { series } = await seedSeriesRow(user.id, 2026, 7, {});
		const august = await createPeriod(user.id, 2026, 8);
		const hogar = await createSection(august.id, { code: "hogar" });
		await createTransaction(hogar.id, {
			seriesId: series.id,
			description: "Arriendo con reajuste",
			amount: 980_000
		});

		await create(authorization, { year: 2026, month: 9 });

		const rows = await storedSeriesRows(series.id);
		expect(
			rows.map(({ month, description, amount }) => [
				month,
				description,
				amount
			])
		).toEqual([
			[7, "Compra en cuotas", 45_990],
			[8, "Arriendo con reajuste", 980_000],
			[9, "Arriendo con reajuste", 980_000]
		]);
	});

	it("does not carry an ended series without rows after the new month", async () => {
		const { user, authorization } = await createUserWithSession();
		const { series } = await seedSeriesRow(user.id, 2026, 8, {
			endedAt: new Date("2026-08-20T12:00:00.000Z")
		});

		const response = await create(authorization, { year: 2026, month: 9 });

		expect(response.status).toBe(201);
		expect(await seriesMonths(series.id)).toEqual(["2026-08"]);
	});

	it("skips in silence a series whose section is not in the new month and carries the rest", async () => {
		const { user, authorization } = await createUserWithSession();
		const { series: travels } = await seedSeriesRow(user.id, 2026, 7, {
			code: "viajes"
		});
		const august = await createPeriod(user.id, 2026, 8);
		const hogar = await createSection(august.id, { code: "hogar" });
		const rent = await createSeries(user.id);
		await createTransaction(hogar.id, { seriesId: rent.id });

		const response = await create(authorization, { year: 2026, month: 9 });

		expect(response.status).toBe(201);
		expect(await seriesMonths(travels.id)).toEqual(["2026-07"]);
		expect(await seriesMonths(rent.id)).toEqual(["2026-08", "2026-09"]);
		expect(
			(await sectionsOfMonth(user.id, 2026, 9)).map(({ code }) => code)
		).toEqual(["hogar"]);
	});

	it("creates a month before all the others with the copied sections and no rows", async () => {
		const { user, authorization } = await createUserWithSession();
		const { series } = await seedSeriesRow(user.id, 2026, 8, {});

		const response = await create(authorization, { year: 2026, month: 7 });

		expect(response.status).toBe(201);
		expect(await sectionsOfMonth(user.id, 2026, 7)).toHaveLength(1);
		expect(await seriesMonths(series.id)).toEqual(["2026-08"]);
		expect(await countOf(Transaction)).toBe(1);
	});

	it("carries every series of the user at once and none of another user", async () => {
		const { user, authorization } = await createUserWithSession();
		const { user: other } = await createUserWithSession();
		const { series: rent, section } = await seedSeriesRow(
			user.id,
			2026,
			8,
			{}
		);
		const phone = await createSeries(user.id, {
			kind: "installment",
			installmentTotal: 6
		});
		await createTransaction(section.id, {
			seriesId: phone.id,
			installmentNumber: 1,
			description: "Celular"
		});
		await createTransaction(section.id, { description: "Sin serie" });
		const { series: foreign } = await seedSeriesRow(other.id, 2026, 8, {});

		await create(authorization, { year: 2026, month: 9 });

		expect(await seriesMonths(rent.id)).toEqual(["2026-08", "2026-09"]);
		expect(await seriesMonths(phone.id)).toEqual(["2026-08", "2026-09"]);
		expect(await seriesMonths(foreign.id)).toEqual(["2026-08"]);
		expect(await countOf(Transaction)).toBe(6);
		await expectSeriesInvariants();
	});

	it("does not carry anything when the month cannot be created", async () => {
		const { user, authorization } = await createUserWithSession();
		const { series } = await seedSeriesRow(user.id, 2026, 8, {});
		await create(authorization, { year: 2026, month: 9 });

		const again = await create(authorization, { year: 2026, month: 9 });

		expectError(again, 409, "PERIOD_ALREADY_EXISTS");
		expect(await seriesMonths(series.id)).toEqual(["2026-08", "2026-09"]);
	});
});

describe("POST /v1/periods carrying the series in parallel", () => {
	it("creates two following months at once with one row of each series in each and the installment closed", async () => {
		const { user, authorization } = await createUserWithSession();
		const { series: rent, section } = await seedSeriesRow(
			user.id,
			2026,
			8,
			{}
		);
		const phone = await createSeries(user.id, {
			kind: "installment",
			installmentTotal: 3
		});
		await createTransaction(section.id, {
			seriesId: phone.id,
			installmentNumber: 1,
			description: "Celular"
		});

		const responses = await Promise.all([
			create(authorization, { year: 2026, month: 9 }),
			create(authorization, { year: 2026, month: 10 })
		]);

		expect(responses.map(({ status }) => status)).toEqual([201, 201]);
		expect(await seriesMonths(rent.id)).toEqual([
			"2026-08",
			"2026-09",
			"2026-10"
		]);
		expect(
			(await storedSeriesRows(phone.id)).map(
				({ month, installmentNumber }) => [month, installmentNumber]
			)
		).toEqual([
			[8, 1],
			[9, 2],
			[10, 3]
		]);
		expect((await seriesById(phone.id))?.endedAt).toBeInstanceOf(Date);
		await expectSeriesInvariants();
	});

	it("leaves a single row of the series in the month for many identical parallel requests", async () => {
		const { user, authorization } = await createUserWithSession();
		const { series } = await seedSeriesRow(user.id, 2026, 8, {});

		const responses = await Promise.all(
			Array.from({ length: 4 }, () =>
				create(authorization, { year: 2026, month: 9 })
			)
		);

		expect(responses.map(({ status }) => status).sort()).toEqual([
			201, 409, 409, 409
		]);
		expect(await seriesMonths(series.id)).toEqual(["2026-08", "2026-09"]);
		await expectSeriesInvariants();
	});

	it("ends with the new description in every month when a PATCH of the following months races with the creation of a month", async () => {
		const { user, authorization } = await createUserWithSession();
		const { series, row } = await seedSeriesRow(user.id, 2026, 8, {});
		await seedRowInMonth(user.id, series.id, 2026, 9, null);

		const [patched, created] = await Promise.all([
			api()
				.patch(`/v1/periods/2026/8/transactions/${row.id}`)
				.query({ scope: "following" })
				.set("Authorization", authorization)
				.send({
					description: "Arriendo con reajuste",
					amount: 980_000
				}),
			create(authorization, { year: 2026, month: 10 })
		]);

		expect(patched.status).toBe(200);
		expect(created.status).toBe(201);
		expect([
			[{ year: 2026, month: 9 }],
			[
				{ year: 2026, month: 9 },
				{ year: 2026, month: 10 }
			]
		]).toContainEqual(
			(patched.body as { propagation: { applied: unknown } }).propagation
				.applied
		);
		expect(
			(await storedSeriesRows(series.id)).map(
				({ month, description, amount }) => [month, description, amount]
			)
		).toEqual([
			[8, "Arriendo con reajuste", 980_000],
			[9, "Arriendo con reajuste", 980_000],
			[10, "Arriendo con reajuste", 980_000]
		]);
		await expectSeriesInvariants();
	});

	it("ends with no row of the series after the deleted one when a DELETE of the following months races with the creation of a month", async () => {
		const { user, authorization } = await createUserWithSession();
		const { series, row } = await seedSeriesRow(user.id, 2026, 8, {});
		await seedRowInMonth(user.id, series.id, 2026, 9, null);

		const [deleted, created] = await Promise.all([
			api()
				.delete(`/v1/periods/2026/8/transactions/${row.id}`)
				.query({ scope: "following" })
				.set("Authorization", authorization),
			create(authorization, { year: 2026, month: 10 })
		]);

		expect(deleted.status).toBe(204);
		expect(created.status).toBe(201);
		expect(await seriesMonths(series.id)).toEqual([]);
		expect((await seriesById(series.id))?.endedAt).toBeInstanceOf(Date);
		expect(await sectionsOfMonth(user.id, 2026, 10)).toHaveLength(1);
	});

	it("ends with the row in every month when a recurring row created for the following months races with the creation of a month", async () => {
		const { user, authorization } = await createUserWithSession();
		const august = await createPeriod(user.id, 2026, 8);
		const hogar = await createSection(august.id, { code: "hogar" });
		await create(authorization, { year: 2026, month: 9 });

		const [posted, created] = await Promise.all([
			api()
				.post("/v1/periods/2026/8/transactions")
				.query({ scope: "following" })
				.set("Authorization", authorization)
				.send({
					sectionId: hogar.id,
					description: "Internet",
					amount: 25_990,
					recurring: true
				}),
			create(authorization, { year: 2026, month: 10 })
		]);

		expect(posted.status).toBe(201);
		expect(created.status).toBe(201);
		const { series } = posted.body as { series: { id: string } };
		expect(await seriesMonths(series.id)).toEqual([
			"2026-08",
			"2026-09",
			"2026-10"
		]);
		await expectSeriesInvariants();
	});
});

const SUMMARY_KEYS = [
	"balance",
	"balancePercentOfIncome",
	"expenses",
	"income",
	"pendingExpenses",
	"sections"
];
const SECTION_SUMMARY_KEYS = [
	"code",
	"countsInTotal",
	"id",
	"myShare",
	"name",
	"paidCount",
	"percentOfIncome",
	"rowCount",
	"total",
	"type"
];
const MOVING_UNIT = 1_000;
const MOVING_ROWS = 8;
const MOVE_ROUNDS = [
	[1, 2, 3, 0, 1, 2, 3, 0],
	[3, 3, 0, 1, 2, 2, 1, 0],
	[0, 1, 1, 2, 3, 0, 0, 3],
	[2, 0, 3, 3, 1, 1, 2, 2]
];

interface SectionSummaryBody {
	id: string;
	code: string;
	name: string;
	type: string;
	countsInTotal: boolean;
	total: number;
	myShare: number;
	rowCount: number;
	paidCount: number;
	percentOfIncome: number | null;
}

interface SummaryBody {
	sections: SectionSummaryBody[];
	income: number;
	expenses: number;
	balance: number;
	pendingExpenses: number;
	balancePercentOfIncome: number | null;
}

interface ListedSection {
	id: string;
	code: string;
	name: string;
	type: string;
	countsInTotal: boolean;
}

interface ListedRow {
	sectionId: string;
	amount: number;
	myShare: number;
	paid: boolean;
}

interface SpreadsheetSections {
	sueldo: Section;
	hogar: Section;
	servicios: Section;
	reembolsos: Section;
	ahorro: Section;
}

interface MovingRow {
	id: string;
	bit: number;
}

interface MovingMonth {
	authorization: string;
	sections: Section[];
	rows: MovingRow[];
}

function summaryPath(year: number | string, month: number | string): string {
	return `${PERIODS_PATH}/${year}/${month}/summary`;
}

function summarize(
	authorization: string,
	year: number | string,
	month: number | string
) {
	return api()
		.get(summaryPath(year, month))
		.set("Authorization", authorization);
}

function moveRow(authorization: string, rowId: string, sectionId: string) {
	return api()
		.patch(`${PERIODS_PATH}/2026/9/transactions/${rowId}`)
		.set("Authorization", authorization)
		.send({ sectionId });
}

function summaryOf(
	section: Section,
	total: number,
	myShare: number,
	extra: Partial<SectionSummaryBody> = {}
): SectionSummaryBody {
	return {
		id: section.id,
		code: section.code,
		name: section.name,
		type: section.type,
		countsInTotal: section.countsInTotal,
		total,
		myShare,
		rowCount: 0,
		paidCount: 0,
		percentOfIncome: null,
		...extra
	};
}

function idsOf(entries: { id: string }[]): string[] {
	return entries.map(({ id }) => id);
}

function overlapOf(masks: number[]): number {
	let seen = 0;
	let overlap = 0;
	for (const mask of masks) {
		overlap |= seen & mask;
		seen |= mask;
	}

	return overlap;
}

function countedShare(
	sections: { type: string; countsInTotal: boolean; myShare: number }[],
	type: string
): number {
	return sections
		.filter(section => section.type === type && section.countsInTotal)
		.reduce((sum, { myShare }) => sum + myShare, 0);
}

function expectSelfConsistentSummary(summary: SummaryBody): void {
	expect(keysOf(summary)).toEqual(SUMMARY_KEYS);
	expect(summary.income).toBe(countedShare(summary.sections, "income"));
	expect(summary.expenses).toBe(countedShare(summary.sections, "expense"));
	expect(summary.balance).toBe(summary.income - summary.expenses);
	expect(summary.balancePercentOfIncome).toBe(
		percentOfIncome(summary.balance, summary.income)
	);
	for (const section of summary.sections)
		expect(section.percentOfIncome).toBe(
			percentOfIncome(section.myShare, summary.income)
		);
}

async function expectedSummary(
	authorization: string,
	year: number,
	month: number
): Promise<SummaryBody> {
	const sectionsResponse = await api()
		.get(`${PERIODS_PATH}/${year}/${month}/sections`)
		.set("Authorization", authorization);
	const rowsResponse = await api()
		.get(`${PERIODS_PATH}/${year}/${month}/transactions`)
		.set("Authorization", authorization);
	const rows = rowsResponse.body as ListedRow[];
	const totals = (sectionsResponse.body as ListedSection[]).map(
		({ id, code, name, type, countsInTotal }) => {
			const own = rows.filter(row => row.sectionId === id);
			return {
				id,
				code,
				name,
				type,
				countsInTotal,
				total: own.reduce((sum, { amount }) => sum + amount, 0),
				myShare: own.reduce((sum, { myShare }) => sum + myShare, 0),
				rowCount: own.length,
				paidCount: own.filter(({ paid }) => paid).length
			};
		}
	);
	const income = countedShare(totals, "income");
	const expenses = countedShare(totals, "expense");
	const balance = income - expenses;
	const countedExpenseIds = totals
		.filter(
			({ type, countsInTotal }) => type === "expense" && countsInTotal
		)
		.map(({ id }) => id);
	const pendingExpenses = rows
		.filter(row => !row.paid && countedExpenseIds.includes(row.sectionId))
		.reduce((sum, { myShare }) => sum + myShare, 0);

	return {
		sections: totals.map(section => ({
			...section,
			percentOfIncome: percentOfIncome(section.myShare, income)
		})),
		income,
		expenses,
		balance,
		pendingExpenses,
		balancePercentOfIncome: percentOfIncome(balance, income)
	};
}

function percentOfIncome(value: number, income: number): number | null {
	if (income <= 0) return null;

	return (
		(Math.sign(value) * Math.round((Math.abs(value) * 1000) / income)) /
			10 || 0
	);
}

async function seedSpreadsheetMonth(
	periodId: string
): Promise<SpreadsheetSections> {
	const sueldo = await createSection(periodId, {
		code: "sueldo",
		name: "Sueldo",
		type: "income",
		sortOrder: 0
	});
	const hogar = await createSection(periodId, {
		code: "hogar",
		name: "Hogar",
		type: "expense",
		sortOrder: 1,
		shareType: "percent",
		shareValue: 50
	});
	const servicios = await createSection(periodId, {
		code: "servicios",
		name: "Servicios",
		type: "expense",
		sortOrder: 2,
		countsInTotal: false
	});
	const reembolsos = await createSection(periodId, {
		code: "reembolsos",
		name: "Reembolsos",
		type: "income",
		sortOrder: 3,
		countsInTotal: false
	});
	const ahorro = await createSection(periodId, {
		code: "ahorro",
		name: "Ahorro",
		type: "expense",
		sortOrder: 4
	});
	await createTransaction(sueldo.id, {
		amount: 3_278_656,
		paid: true,
		paidAt: new Date("2026-09-05T15:00:00Z")
	});
	await createTransaction(hogar.id, { amount: 950_000 });
	await createTransaction(hogar.id, {
		description: "Supermercado",
		amount: 300_000,
		shareType: "fixed",
		shareValue: 100_000,
		paid: true,
		paidAt: new Date("2026-09-06T15:00:00Z")
	});
	const withItems = await createTransaction(hogar.id, {
		description: "Feria",
		amount: 55_990
	});
	await createTransactionItem(withItems.id, {
		amount: 45_990,
		shareType: "percent",
		shareValue: 50
	});
	await createTransactionItem(withItems.id, {
		description: "Pan",
		amount: 10_000
	});
	await createTransaction(servicios.id, { amount: 45_990 });
	await createTransaction(reembolsos.id, { amount: 80_000 });

	return { sueldo, hogar, servicios, reembolsos, ahorro };
}

async function seedMovingMonth(): Promise<MovingMonth> {
	const { user, authorization } = await createUserWithSession();
	const period = await createPeriod(user.id, 2026, 9);
	const sections = [
		await createSection(period.id, {
			sortOrder: 0,
			shareType: "percent",
			shareValue: 30
		}),
		await createSection(period.id, {
			sortOrder: 1,
			shareType: "fixed",
			shareValue: 30_000
		}),
		await createSection(period.id, { sortOrder: 2, countsInTotal: false }),
		await createSection(period.id, { sortOrder: 3, type: "income" })
	];
	const rows: MovingRow[] = [];
	for (let index = 0; index < MOVING_ROWS; index++) {
		const bit = 2 ** index;
		const row = await createTransaction(sections[index % 4].id, {
			description: `Fila ${index}`,
			amount: bit * MOVING_UNIT,
			shareType: "percent",
			shareValue: 50
		});
		rows.push({ id: row.id, bit });
	}

	return { authorization, sections, rows };
}

interface SeriesSeed {
	kind?: "recurring" | "installment";
	installmentTotal?: number | null;
	installmentNumber?: number | null;
	endedAt?: Date | null;
	code?: string;
}

async function seedSeriesRow(
	userId: string,
	year: number,
	month: number,
	{
		kind = "recurring",
		installmentTotal = null,
		installmentNumber = null,
		endedAt = null,
		code = "hogar"
	}: SeriesSeed
) {
	const period = await createPeriod(userId, year, month);
	const section = await createSection(period.id, { code });
	const series = await createSeries(userId, {
		kind,
		installmentTotal,
		endedAt
	});
	const row = await createTransaction(section.id, {
		seriesId: series.id,
		installmentNumber,
		description: "Compra en cuotas",
		amount: 45_990
	});

	return { period, section, series, row };
}

async function seedRowInMonth(
	userId: string,
	seriesId: string,
	year: number,
	month: number,
	installmentNumber: number | null
) {
	const period = await createPeriod(userId, year, month);
	const section = await createSection(period.id, { code: "hogar" });

	return await createTransaction(section.id, {
		seriesId,
		installmentNumber,
		description: "Compra en cuotas",
		amount: 45_990
	});
}
