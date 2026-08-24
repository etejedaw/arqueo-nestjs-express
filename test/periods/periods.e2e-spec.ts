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
	createTransaction,
	periodsOf,
	sectionsOf,
	usersRepository
} from "../helpers/factories.helper";
import { expectError, keysOf } from "../helpers/http.helper";

const PERIODS_PATH = "/v1/periods";
const PERIOD_KEYS = ["id", "month", "year"];
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;
const MIN_MONTH = 1;
const MAX_MONTH = 12;

function periodPath(year: number | string, month: number | string): string {
	return `${PERIODS_PATH}/${year}/${month}`;
}

async function countOf(entity: new () => object): Promise<number> {
	return await testApp().get(DataSource).getRepository(entity).count();
}

async function sessionOfDeletedUser(): Promise<string> {
	const { user } = await createUserWithSession();
	const authorization = bearer(await signAccessToken(user.id));
	await testApp().get(DataSource).getRepository(User).delete(user.id);

	return authorization;
}

useTestApp();

describe("GET /v1/periods", () => {
	it("rejects a request without a session", async () => {
		const response = await api().get(PERIODS_PATH);

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("rejects a garbage token", async () => {
		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", "Bearer not-a-token");

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("rejects an authorization header that is not a bearer token", async () => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", authorization.replace("Bearer ", "Basic "));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("rejects the token of a deleted user", async () => {
		const authorization = await sessionOfDeletedUser();

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", authorization);

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("answers an empty list when the user has no periods", async () => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual([]);
	});

	it("lists only the periods of the current user, in order", async () => {
		const { user, authorization } = await createUserWithSession();
		const { user: otherUser } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);
		await createPeriod(user.id, 2025, 12);
		await createPeriod(otherUser.id, 2026, 1);

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual([
			{ id: expect.any(String) as string, year: 2025, month: 12 },
			{ id: expect.any(String) as string, year: 2026, month: 9 }
		]);
	});

	it("orders by year first and then by month, whatever the insertion order", async () => {
		const { user, authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 3);
		await createPeriod(user.id, 2025, 11);
		await createPeriod(user.id, 2026, 1);
		await createPeriod(user.id, 2025, 2);

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(
			(response.body as { year: number; month: number }[]).map(
				({ year, month }) => [year, month]
			)
		).toEqual([
			[2025, 2],
			[2025, 11],
			[2026, 1],
			[2026, 3]
		]);
	});

	it("exposes only id, year and month in each item", async () => {
		const { user, authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", authorization);

		const [period] = response.body as object[];
		expect(keysOf(period)).toEqual(PERIOD_KEYS);
	});

	it("does not list the periods of the user to a different user", async () => {
		const { user } = await createUserWithSession();
		const { authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual([]);
	});

	it("lists to an admin only their own periods, never those of other users", async () => {
		const { user: admin, authorization } = await createUserWithSession({
			isAdmin: true
		});
		const { user } = await createUserWithSession();
		const own = await createPeriod(admin.id, 2026, 9);
		await createPeriod(user.id, 2026, 8);

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual([{ id: own.id, year: 2026, month: 9 }]);
	});
});

describe("GET /v1/periods with unexpected input", () => {
	it("ignores a userId and other unexpected query params and lists only the own periods", async () => {
		const { user, authorization } = await createUserWithSession();
		const { user: otherUser } = await createUserWithSession();
		await createPeriod(user.id, 2026, 8);
		await createPeriod(user.id, 2026, 9);
		await createPeriod(otherUser.id, 2026, 10);

		const response = await api()
			.get(PERIODS_PATH)
			.query({ userId: otherUser.id, year: 2026, month: 10, limit: 1 })
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(
			(response.body as Period[]).map(({ year, month }) => [year, month])
		).toEqual([
			[2026, 8],
			[2026, 9]
		]);
	});

	it("answers the same list with a trailing slash", async () => {
		const { user, authorization } = await createUserWithSession();
		const period = await createPeriod(user.id, 2026, 9);

		const response = await api()
			.get(`${PERIODS_PATH}/`)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual([
			{ id: period.id, year: 2026, month: 9 }
		]);
	});

	it("stops listing a period right after another tab deletes it", async () => {
		const { user, authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 8);
		await createPeriod(user.id, 2026, 9);
		await api()
			.delete(periodPath(2026, 9))
			.set("Authorization", authorization)
			.expect(204);

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(
			(response.body as Period[]).map(({ year, month }) => [year, month])
		).toEqual([[2026, 8]]);
	});

	it("rejects the token of a user deactivated meanwhile", async () => {
		const { user, authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);
		await usersRepository().softDelete(user.id);

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", authorization);

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("rejects a token that expired while the user was working", async () => {
		const { user } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);
		const expired = bearer(
			await signAccessToken(user.id, { expiresIn: -10 })
		);

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", expired);

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("keeps listing the own periods after the admin role is removed meanwhile", async () => {
		const { user, authorization } = await createUserWithSession({
			isAdmin: true
		});
		await createPeriod(user.id, 2026, 9);
		await usersRepository().update(user.id, { isAdmin: false });

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toHaveLength(1);
	});

	it("keeps listing with the same token after the password is reset meanwhile", async () => {
		const { user, authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);
		await resetPasswordOf(user.id);

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toHaveLength(1);
	});
});

describe("GET /v1/periods/:year/:month", () => {
	it("answers the period with its exact shape", async () => {
		const { user, authorization } = await createUserWithSession();
		const period = await createPeriod(user.id, 2026, 9);

		const response = await api()
			.get(periodPath(2026, 9))
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({ id: period.id, year: 2026, month: 9 });
		expect(keysOf(response.body)).toEqual(PERIOD_KEYS);
	});

	it("accepts a month with a leading zero", async () => {
		const { user, authorization } = await createUserWithSession();
		const period = await createPeriod(user.id, 2026, 9);

		const response = await api()
			.get(periodPath(2026, "09"))
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({ id: period.id, year: 2026, month: 9 });
	});

	it("rejects a request without a session", async () => {
		const response = await api().get(periodPath(2026, 9));

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("rejects the token of a deleted user", async () => {
		const authorization = await sessionOfDeletedUser();

		const response = await api()
			.get(periodPath(2026, 9))
			.set("Authorization", authorization);

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("answers 404 when the period does not exist", async () => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.get(periodPath(2026, 9))
			.set("Authorization", authorization);

		expectError(response, 404, "PERIOD_NOT_FOUND");
	});

	it("answers 404 for the period of another user, as if it did not exist", async () => {
		const { user } = await createUserWithSession();
		const { authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);

		const response = await api()
			.get(periodPath(2026, 9))
			.set("Authorization", authorization);

		expectError(response, 404, "PERIOD_NOT_FOUND");
	});

	it("answers 404 to an admin for the period of another user", async () => {
		const { user } = await createUserWithSession();
		const { authorization } = await createUserWithSession({
			isAdmin: true
		});
		await createPeriod(user.id, 2026, 9);

		const response = await api()
			.get(periodPath(2026, 9))
			.set("Authorization", authorization);

		expectError(response, 404, "PERIOD_NOT_FOUND");
	});

	it.each([
		["a year below the minimum", MIN_YEAR - 1, 6],
		["a year above the maximum", MAX_YEAR + 1, 6],
		["a month of zero", 2026, MIN_MONTH - 1],
		["a month above twelve", 2026, MAX_MONTH + 1],
		["a negative month", 2026, -1],
		["a negative year", -2026, 6]
	])("answers 400 for %s", async (_, year, month) => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.get(periodPath(year, month))
			.set("Authorization", authorization);

		expectError(response, 400, "INVALID_PERIOD");
	});

	it.each([
		["a year with letters", "abc", "6"],
		["a month with letters", "2026", "abc"],
		["a decimal month", "2026", "9.5"],
		["a decimal year", "2026.5", "9"],
		["a hexadecimal month", "2026", "0x9"],
		["a month in exponent notation", "2026", "9e0"]
	])("answers 400 for %s", async (_, year, month) => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.get(periodPath(year, month))
			.set("Authorization", authorization);

		expectError(response, 400);
	});

	it.each([
		[MIN_YEAR, MIN_MONTH],
		[MAX_YEAR, MAX_MONTH]
	])("finds the boundary period %s-%s", async (year, month) => {
		const { user, authorization } = await createUserWithSession();
		const period = await createPeriod(user.id, year, month);

		const response = await api()
			.get(periodPath(year, month))
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({ id: period.id, year, month });
	});
});

describe("GET /v1/periods/:year/:month with unexpected input", () => {
	it.each([
		["an exponent year", "1e3", "6", "BAD_REQUEST"],
		["a year in exponent notation", "2.026e3", "9", "BAD_REQUEST"],
		["a month with a trailing text", "2026", "9abc", "BAD_REQUEST"],
		["an enormous year", "100000000000000000000", "6", "INVALID_PERIOD"],
		["a boolean month", "2026", "true", "BAD_REQUEST"],
		["a null month", "2026", "null", "BAD_REQUEST"],
		["an undefined month", "2026", "undefined", "BAD_REQUEST"],
		["the month 00", "2026", "00", "INVALID_PERIOD"],
		["the month 13", "2026", "13", "INVALID_PERIOD"],
		["the month 1.0", "2026", "1.0", "BAD_REQUEST"],
		["a month with a plus sign", "2026", "+9", "BAD_REQUEST"],
		["a month of minus zero", "2026", "-0", "INVALID_PERIOD"],
		["a month with a decimal comma", "2026", "9,0", "BAD_REQUEST"],
		["a year with a thousands separator", "2.026", "9", "BAD_REQUEST"],
		[
			"a month with an encoded leading space",
			"2026",
			"%209",
			"BAD_REQUEST"
		],
		[
			"a month with an encoded trailing space",
			"2026",
			"9%20",
			"BAD_REQUEST"
		],
		["a month in Arabic-Indic digits", "2026", "%D9%A9", "BAD_REQUEST"],
		[
			"a year in full-width digits",
			"%EF%BC%92%EF%BC%90%EF%BC%92%EF%BC%96",
			"9",
			"BAD_REQUEST"
		]
	])("answers 400 for %s", async (_, year, month, code) => {
		const { user, authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);

		const response = await api()
			.get(periodPath(year, month))
			.set("Authorization", authorization);

		expectError(response, 400, code);
	});

	it.each([
		["a year with a leading zero", "02026", "9"],
		["a year and month with leading zeros", "02026", "009"],
		["a percent-encoded year and month", "%32%30%32%36", "%39"]
	])("reads %s as the same period", async (_, year, month) => {
		const { user, authorization } = await createUserWithSession();
		const period = await createPeriod(user.id, 2026, 9);

		const response = await api()
			.get(periodPath(year, month))
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({ id: period.id, year: 2026, month: 9 });
	});

	it("reads the period with a trailing slash", async () => {
		const { user, authorization } = await createUserWithSession();
		const period = await createPeriod(user.id, 2026, 9);

		const response = await api()
			.get(`${periodPath(2026, 9)}/`)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({ id: period.id, year: 2026, month: 9 });
	});

	it("answers 404 NOT_FOUND for a doubled slash between the year and the month", async () => {
		const { user, authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);

		const response = await api()
			.get(`${PERIODS_PATH}/2026//9`)
			.set("Authorization", authorization);

		expectError(response, 404, "NOT_FOUND");
	});

	it("answers 404 NOT_FOUND for the id of the period in place of the year and month", async () => {
		const { user, authorization } = await createUserWithSession();
		const period = await createPeriod(user.id, 2026, 9);

		const response = await api()
			.get(`${PERIODS_PATH}/${period.id}`)
			.set("Authorization", authorization);

		expectError(response, 404, "NOT_FOUND");
	});

	it("answers 400 for the id of the period in place of the year", async () => {
		const { user, authorization } = await createUserWithSession();
		const period = await createPeriod(user.id, 2026, 9);

		const response = await api()
			.get(periodPath(period.id, 9))
			.set("Authorization", authorization);

		expectError(response, 400, "BAD_REQUEST");
	});

	it("ignores query params that try to pick another month or another user", async () => {
		const { user, authorization } = await createUserWithSession();
		const { user: otherUser } = await createUserWithSession();
		const period = await createPeriod(user.id, 2026, 9);
		await createPeriod(user.id, 2026, 10);
		await createPeriod(otherUser.id, 2026, 9);

		const response = await api()
			.get(periodPath(2026, 9))
			.query({ month: 10, userId: otherUser.id })
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({ id: period.id, year: 2026, month: 9 });
	});

	it("rejects the token of a user deactivated meanwhile", async () => {
		const { user, authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);
		await usersRepository().softDelete(user.id);

		const response = await api()
			.get(periodPath(2026, 9))
			.set("Authorization", authorization);

		expectError(response, 401, "UNAUTHORIZED");
	});

	it("keeps reading the own period after the admin role is removed meanwhile", async () => {
		const { user, authorization } = await createUserWithSession({
			isAdmin: true
		});
		const period = await createPeriod(user.id, 2026, 9);
		await usersRepository().update(user.id, { isAdmin: false });

		const response = await api()
			.get(periodPath(2026, 9))
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({ id: period.id, year: 2026, month: 9 });
	});

	it("keeps reading with the same token after the password is reset meanwhile", async () => {
		const { user, authorization } = await createUserWithSession();
		const period = await createPeriod(user.id, 2026, 9);
		await resetPasswordOf(user.id);

		const response = await api()
			.get(periodPath(2026, 9))
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({ id: period.id, year: 2026, month: 9 });
	});
});

describe("DELETE /v1/periods/:year/:month", () => {
	it("deletes the period with its sections and rows", async () => {
		const { user, authorization } = await createUserWithSession();
		const period = await createPeriod(user.id, 2026, 9);
		const first = await createSection(period.id);
		const second = await createSection(period.id);
		await createTransaction(first.id);
		await createTransaction(first.id, { description: "Luz" });
		await createTransaction(second.id);

		const response = await api()
			.delete(periodPath(2026, 9))
			.set("Authorization", authorization);

		expect(response.status).toBe(204);
		expect(response.body).toEqual({});
		expect(await periodsOf(user.id)).toEqual([]);
		expect(await sectionsOf(period.id)).toEqual([]);
		expect(await countOf(Transaction)).toBe(0);
	});

	it("does not touch the other periods of the same user", async () => {
		const { user, authorization } = await createUserWithSession();
		const doomed = await createPeriod(user.id, 2026, 9);
		const kept = await createPeriod(user.id, 2026, 10);
		await createSection(doomed.id);
		const keptSection = await createSection(kept.id);
		await createTransaction(keptSection.id);

		const response = await api()
			.delete(periodPath(2026, 9))
			.set("Authorization", authorization);

		expect(response.status).toBe(204);
		expect((await periodsOf(user.id)).map(({ id }) => id)).toEqual([
			kept.id
		]);
		expect((await sectionsOf(kept.id)).map(({ id }) => id)).toEqual([
			keptSection.id
		]);
		expect(await countOf(Transaction)).toBe(1);
	});

	it("does not touch the periods, sections or rows of other users", async () => {
		const { user, authorization } = await createUserWithSession();
		const { user: otherUser } = await createUserWithSession();
		const mine = await createPeriod(user.id, 2026, 9);
		const theirs = await createPeriod(otherUser.id, 2026, 9);
		const theirSection = await createSection(theirs.id);
		await createTransaction(theirSection.id);
		await createSection(mine.id);

		const response = await api()
			.delete(periodPath(2026, 9))
			.set("Authorization", authorization);

		expect(response.status).toBe(204);
		expect(await periodsOf(otherUser.id)).toHaveLength(1);
		expect(await sectionsOf(theirs.id)).toHaveLength(1);
		expect(await countOf(Transaction)).toBe(1);
		expect(await countOf(Period)).toBe(1);
		expect(await countOf(Section)).toBe(1);
	});

	it("answers 404 for the period of another user and leaves it intact", async () => {
		const { user } = await createUserWithSession();
		const { authorization } = await createUserWithSession();
		const period = await createPeriod(user.id, 2026, 9);
		await createSection(period.id);

		const response = await api()
			.delete(periodPath(2026, 9))
			.set("Authorization", authorization);

		expectError(response, 404, "PERIOD_NOT_FOUND");
		expect(await periodsOf(user.id)).toHaveLength(1);
		expect(await sectionsOf(period.id)).toHaveLength(1);
	});

	it("answers 404 to an admin for the period of another user and leaves it intact", async () => {
		const { user } = await createUserWithSession();
		const { authorization } = await createUserWithSession({
			isAdmin: true
		});
		const period = await createPeriod(user.id, 2026, 9);
		await createSection(period.id);

		const response = await api()
			.delete(periodPath(2026, 9))
			.set("Authorization", authorization);

		expectError(response, 404, "PERIOD_NOT_FOUND");
		expect(await periodsOf(user.id)).toHaveLength(1);
		expect(await sectionsOf(period.id)).toHaveLength(1);
	});

	it("answers 404 when the period does not exist", async () => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.delete(periodPath(2026, 9))
			.set("Authorization", authorization);

		expectError(response, 404, "PERIOD_NOT_FOUND");
	});

	it("rejects a request without a session and keeps the period", async () => {
		const { user } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);

		const response = await api().delete(periodPath(2026, 9));

		expectError(response, 401, "UNAUTHORIZED");
		expect(await periodsOf(user.id)).toHaveLength(1);
	});

	it("rejects the token of a deleted user", async () => {
		const authorization = await sessionOfDeletedUser();

		const response = await api()
			.delete(periodPath(2026, 9))
			.set("Authorization", authorization);

		expectError(response, 401, "UNAUTHORIZED");
	});

	it.each([
		["a year below the minimum", "1999", "6"],
		["a year above the maximum", "2101", "6"],
		["a month of zero", "2026", "0"],
		["a month above twelve", "2026", "13"],
		["a negative month", "2026", "-1"],
		["a month with letters", "2026", "abc"],
		["a decimal month", "2026", "9.5"],
		["a year with letters", "abc", "6"]
	])("answers 400 for %s and deletes nothing", async (_, year, month) => {
		const { user, authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 6);

		const response = await api()
			.delete(periodPath(year, month))
			.set("Authorization", authorization);

		expectError(response, 400);
		expect(await periodsOf(user.id)).toHaveLength(1);
	});
});

describe("DELETE /v1/periods/:year/:month with unexpected input", () => {
	it("answers 404 the second time the same period is deleted", async () => {
		const { user, authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);

		const first = await api()
			.delete(periodPath(2026, 9))
			.set("Authorization", authorization);
		const second = await api()
			.delete(periodPath(2026, 9))
			.set("Authorization", authorization);

		expect(first.status).toBe(204);
		expectError(second, 404, "PERIOD_NOT_FOUND");
	});

	it("never answers a 500 when the same period is deleted twice in parallel", async () => {
		const { user, authorization } = await createUserWithSession();
		const period = await createPeriod(user.id, 2026, 9);
		await createSection(period.id);

		const responses = await Promise.all([
			api()
				.delete(periodPath(2026, 9))
				.set("Authorization", authorization),
			api()
				.delete(periodPath(2026, 9))
				.set("Authorization", authorization)
		]);

		const statuses = responses.map(({ status }) => status).sort();
		expect(statuses[0]).toBe(204);
		expect([204, 404]).toContain(statuses[1]);
		expect(await periodsOf(user.id)).toEqual([]);
	});

	it("answers 404 when a deleted period is read afterwards", async () => {
		const { user, authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);
		await api()
			.delete(periodPath(2026, 9))
			.set("Authorization", authorization);

		const response = await api()
			.get(periodPath(2026, 9))
			.set("Authorization", authorization);

		expectError(response, 404, "PERIOD_NOT_FOUND");
	});

	it("deletes the period written with leading zeros", async () => {
		const { user, authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);

		const response = await api()
			.delete(periodPath("02026", "09"))
			.set("Authorization", authorization);

		expect(response.status).toBe(204);
		expect(await periodsOf(user.id)).toEqual([]);
	});

	it.each([
		["a hexadecimal month", "2026", "0x6", "BAD_REQUEST"],
		["a month in exponent notation", "2026", "6e0", "BAD_REQUEST"],
		["the month 00", "2026", "00", "INVALID_PERIOD"],
		["the month 6.0", "2026", "6.0", "BAD_REQUEST"],
		["a month with a plus sign", "2026", "+6", "BAD_REQUEST"],
		["a month with an encoded space", "2026", "%206", "BAD_REQUEST"],
		["an enormous year", "100000000000000000000", "6", "INVALID_PERIOD"],
		["a month in Arabic-Indic digits", "2026", "%D9%A6", "BAD_REQUEST"]
	])(
		"answers 400 for %s and deletes nothing",
		async (_, year, month, code) => {
			const { user, authorization } = await createUserWithSession();
			await createPeriod(user.id, 2026, 6);

			const response = await api()
				.delete(periodPath(year, month))
				.set("Authorization", authorization);

			expectError(response, 400, code);
			expect(await periodsOf(user.id)).toHaveLength(1);
		}
	);

	it("answers 404 NOT_FOUND for the id of the period in place of the year and month and keeps it", async () => {
		const { user, authorization } = await createUserWithSession();
		const period = await createPeriod(user.id, 2026, 9);

		const response = await api()
			.delete(`${PERIODS_PATH}/${period.id}`)
			.set("Authorization", authorization);

		expectError(response, 404, "NOT_FOUND");
		expect(await periodsOf(user.id)).toHaveLength(1);
	});

	it("ignores a JSON body that tries to pick another user", async () => {
		const { user, authorization } = await createUserWithSession();
		const { user: otherUser } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);
		await createPeriod(otherUser.id, 2026, 9);

		const response = await api()
			.delete(periodPath(2026, 9))
			.set("Authorization", authorization)
			.send({ userId: otherUser.id, force: true });

		expect(response.status).toBe(204);
		expect(await periodsOf(user.id)).toEqual([]);
		expect(await periodsOf(otherUser.id)).toHaveLength(1);
	});

	it("answers 415 for a plain text body and keeps the period", async () => {
		const { user, authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);

		const response = await api()
			.delete(periodPath(2026, 9))
			.set("Authorization", authorization)
			.set("Content-Type", "text/plain")
			.send("borrar");

		expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
		expect(await periodsOf(user.id)).toHaveLength(1);
	});

	it("keeps the sections copied to another month when the source month is deleted", async () => {
		const { user, authorization } = await createUserWithSession();
		const source = await createPeriod(user.id, 2026, 8);
		await createSection(source.id, { code: "arriendo", name: "Arriendo" });
		await createSection(source.id, { code: "sueldo", name: "Sueldo" });
		const created = await api()
			.post(PERIODS_PATH)
			.set("Authorization", authorization)
			.send({ year: 2026, month: 9 })
			.expect(201);

		const response = await api()
			.delete(periodPath(2026, 8))
			.set("Authorization", authorization);

		expect(response.status).toBe(204);
		const copies = await sectionsOf((created.body as Period).id);
		expect(copies.map(({ code }) => code).sort()).toEqual([
			"arriendo",
			"sueldo"
		]);
	});

	it("rejects the token of a user deactivated meanwhile and keeps the period", async () => {
		const { user, authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);
		await usersRepository().softDelete(user.id);

		const response = await api()
			.delete(periodPath(2026, 9))
			.set("Authorization", authorization);

		expectError(response, 401, "UNAUTHORIZED");
		expect(await periodsOf(user.id)).toHaveLength(1);
	});

	it("deletes the own period after the admin role is removed meanwhile", async () => {
		const { user, authorization } = await createUserWithSession({
			isAdmin: true
		});
		await createPeriod(user.id, 2026, 9);
		await usersRepository().update(user.id, { isAdmin: false });

		const response = await api()
			.delete(periodPath(2026, 9))
			.set("Authorization", authorization);

		expect(response.status).toBe(204);
		expect(await periodsOf(user.id)).toEqual([]);
	});

	it("deletes with the same token after the password is reset meanwhile", async () => {
		const { user, authorization } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);
		await resetPasswordOf(user.id);

		const response = await api()
			.delete(periodPath(2026, 9))
			.set("Authorization", authorization);

		expect(response.status).toBe(204);
		expect(await periodsOf(user.id)).toEqual([]);
	});
});

async function resetPasswordOf(userId: string): Promise<void> {
	await usersRepository().update(userId, {
		password: "$2b$04$another-not-real-hash"
	});
}
