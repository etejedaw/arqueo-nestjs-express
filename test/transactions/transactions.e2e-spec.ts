import type { Test } from "supertest";
import { DataSource, DeepPartial } from "typeorm";

import { Section } from "../../src/sections/entities/section.entity";
import { Transaction } from "../../src/transactions/entities/transaction.entity";
import { TransactionItem } from "../../src/transactions/entities/transaction-item.entity";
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
	createTransactionItem,
	itemsOf,
	transactionById,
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
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const MAX_AMOUNT = Number.MAX_SAFE_INTEGER;
const MAX_INT = 2_147_483_647;
const MAX_DESCRIPTION_LENGTH = 200;
const MAX_NOTES_LENGTH = 2000;
const CLOCK_TOLERANCE_MS = 10_000;
const TRANSACTION_RESPONSE_KEYS = [
	"amount",
	"description",
	"id",
	"items",
	"myShare",
	"notes",
	"paid",
	"paidAt",
	"sectionId",
	"shareType",
	"shareValue",
	"sortOrder"
];
const ITEM_RESPONSE_KEYS = [
	"amount",
	"date",
	"description",
	"id",
	"myShare",
	"shareType",
	"shareValue"
];
const INVALID_MONTHS = ["0", "13", "-1", "abc", "9.5"];
const INVALID_YEARS = ["1999", "2101", "abc", "2026.5", "-2026"];
const NOT_UUIDS = ["abc", "123", "00000000-0000-0000-0000", "null"];
const MALFORMED_IDS = [
	"{00000000-0000-4000-8000-000000000000}",
	"00000000000040008000000000000000",
	"00000000-0000-4000-8000-000000000000%20",
	"00000000-0000-4000-8000-0000000000000",
	"undefined"
];
const ANOTHER_RESOURCE_KINDS = [
	"period",
	"user",
	"section",
	"item",
	"another user transaction"
] as const;
const CONTRACT_INVALID_VALUES: Record<string, unknown[]> = {
	sectionId: [9, "abc", "00000000-0000-0000-0000", ""],
	description: [9, "", "!!!", "   ", "🏠", "¡¿?!", "---"],
	amount: [9.5, "100", MAX_AMOUNT + 1, -(MAX_AMOUNT + 1), 1e20],
	shareType: ["other", ""],
	shareValue: [9.5, -1],
	paid: ["true"],
	notes: [9],
	sortOrder: [9.5, -1]
};
const WRONG_SHAPE_VALUES: Record<string, unknown[]> = {
	sectionId: [
		null,
		true,
		[],
		{},
		123,
		["00000000-0000-4000-8000-000000000000"],
		"{00000000-0000-4000-8000-000000000000}"
	],
	description: [true, null, [], ["Arriendo"], {}, { a: 1 }, "   ", "\n\t", 9],
	amount: [
		null,
		true,
		[],
		[100],
		{},
		"100",
		"1e3",
		"abc",
		"",
		1.5,
		0.1,
		MAX_AMOUNT + 1,
		-(MAX_AMOUNT + 1),
		1e20,
		-1e20,
		"9007199254740991"
	],
	shareType: [9, [], {}, true, "PERCENT", " fixed ", "other", ""],
	shareValue: [
		"9",
		true,
		[],
		{},
		"abc",
		"50%",
		1e20,
		MAX_AMOUNT + 1,
		9.5,
		-1
	],
	paid: ["true", "false", 0, 1, null, [], {}, "sí"],
	notes: [9, true, [], {}, "n".repeat(MAX_NOTES_LENGTH + 1)],
	sortOrder: [
		"9",
		null,
		true,
		[],
		{},
		"abc",
		MAX_INT + 1,
		1e20,
		"1e3",
		9.5,
		-1
	]
};
const INVALID_SHARES: [string, Record<string, unknown>][] = [
	["only a percent type", { shareType: "percent" }],
	["only a fixed type", { shareType: "fixed" }],
	["only a value", { shareValue: 50 }],
	["a value above 100 and no type", { shareValue: 150 }],
	["a null type with a value", { shareType: null, shareValue: 50 }],
	["a type with a null value", { shareType: "percent", shareValue: null }],
	["101 percent", { shareType: "percent", shareValue: 101 }],
	[
		"the largest integer as percent",
		{ shareType: "percent", shareValue: MAX_AMOUNT }
	]
];
const FORBIDDEN_FIELDS: [string, unknown][] = [
	["id", UNKNOWN_ID],
	["paidAt", "2026-09-05T22:10:00.000Z"],
	["createdAt", "2026-09-05T22:10:00.000Z"],
	["updatedAt", "2026-09-05T22:10:00.000Z"],
	["items", []],
	["myShare", 1],
	["transactionId", UNKNOWN_ID],
	["periodId", UNKNOWN_ID],
	["unknown", "x"]
];
const ROW_SHARE_CASES: [
	string,
	DeepPartial<Section>,
	DeepPartial<Transaction>,
	number
][] = [
	[
		"the whole amount for the default section share",
		{ shareType: "percent", shareValue: 100 },
		{ amount: 973_750 },
		973_750
	],
	[
		"a section percent rounded away from zero on a positive half",
		{ shareType: "percent", shareValue: 50 },
		{ amount: 100_001 },
		50_001
	],
	[
		"a section percent rounded away from zero on a negative half",
		{ shareType: "percent", shareValue: 50 },
		{ amount: -100_001 },
		-50_001
	],
	[
		"a section percent that rounds 3.5 to 4",
		{ shareType: "percent", shareValue: 50 },
		{ amount: 7 },
		4
	],
	[
		"a section percent that rounds -3.5 to -4",
		{ shareType: "percent", shareValue: 50 },
		{ amount: -7 },
		-4
	],
	[
		"a section percent that rounds 0.5 to 1",
		{ shareType: "percent", shareValue: 25 },
		{ amount: 2 },
		1
	],
	[
		"a section percent that rounds -0.5 to -1",
		{ shareType: "percent", shareValue: 25 },
		{ amount: -2 },
		-1
	],
	[
		"a section percent of zero",
		{ shareType: "percent", shareValue: 0 },
		{ amount: 100_000 },
		0
	],
	[
		"a section percent over an amount of zero",
		{ shareType: "percent", shareValue: 50 },
		{ amount: 0 },
		0
	],
	[
		"an exact percent of a huge amount",
		{ shareType: "percent", shareValue: 10 },
		{ amount: 9_007_199_254_740_990 },
		900_719_925_474_099
	],
	[
		"an exact percent of a huge negative amount",
		{ shareType: "percent", shareValue: 70 },
		{ amount: -9_007_199_254_740_990 },
		-6_305_039_478_318_693
	],
	[
		"half of the largest safe integer rounded away from zero",
		{ shareType: "percent", shareValue: 50 },
		{ amount: MAX_AMOUNT },
		4_503_599_627_370_496
	],
	[
		"half of the smallest safe integer rounded away from zero",
		{ shareType: "percent", shareValue: 50 },
		{ amount: -MAX_AMOUNT },
		-4_503_599_627_370_496
	],
	[
		"the whole largest safe integer at 100 percent",
		{ shareType: "percent", shareValue: 100 },
		{ amount: MAX_AMOUNT },
		MAX_AMOUNT
	],
	[
		"the whole smallest safe integer at 100 percent",
		{ shareType: "percent", shareValue: 100 },
		{ amount: -MAX_AMOUNT },
		-MAX_AMOUNT
	],
	[
		"a section fixed share below the amount",
		{ shareType: "fixed", shareValue: 150_000 },
		{ amount: 973_750 },
		150_000
	],
	[
		"a section fixed share capped at a smaller amount",
		{ shareType: "fixed", shareValue: 150_000 },
		{ amount: 100_000 },
		100_000
	],
	[
		"a section fixed share equal to the amount",
		{ shareType: "fixed", shareValue: 150_000 },
		{ amount: 150_000 },
		150_000
	],
	[
		"a section fixed share with the sign of a negative amount",
		{ shareType: "fixed", shareValue: 150_000 },
		{ amount: -973_750 },
		-150_000
	],
	[
		"a section fixed share capped at a negative amount",
		{ shareType: "fixed", shareValue: 150_000 },
		{ amount: -100_000 },
		-100_000
	],
	[
		"a section fixed share of zero",
		{ shareType: "fixed", shareValue: 0 },
		{ amount: 973_750 },
		0
	],
	[
		"a section fixed share over an amount of zero",
		{ shareType: "fixed", shareValue: 150_000 },
		{ amount: 0 },
		0
	],
	[
		"the largest safe integer as a fixed share of a small amount",
		{ shareType: "fixed", shareValue: MAX_AMOUNT },
		{ amount: -5 },
		-5
	],
	[
		"a small fixed share of the smallest safe integer",
		{ shareType: "fixed", shareValue: 100 },
		{ amount: -MAX_AMOUNT },
		-100
	],
	[
		"a row percent over the share of the section",
		{ shareType: "fixed", shareValue: 99 },
		{ shareType: "percent", shareValue: 25, amount: 1000 },
		250
	],
	[
		"a row fixed share over the share of the section",
		{ shareType: "percent", shareValue: 50 },
		{ shareType: "fixed", shareValue: 400, amount: 1000 },
		400
	],
	[
		"a row fixed share with the sign of a negative amount",
		{ shareType: "percent", shareValue: 50 },
		{ shareType: "fixed", shareValue: 400, amount: -1000 },
		-400
	],
	[
		"a row percent rounded away from zero",
		{ shareType: "fixed", shareValue: 1 },
		{ shareType: "percent", shareValue: 50, amount: 5 },
		3
	],
	[
		"a negative row percent rounded away from zero",
		{ shareType: "fixed", shareValue: 1 },
		{ shareType: "percent", shareValue: 50, amount: -5 },
		-3
	],
	[
		"a row percent of 15 over 10",
		{ shareType: "fixed", shareValue: 1 },
		{ shareType: "percent", shareValue: 15, amount: 10 },
		2
	],
	[
		"a row percent of 15 over -10",
		{ shareType: "fixed", shareValue: 1 },
		{ shareType: "percent", shareValue: 15, amount: -10 },
		-2
	],
	[
		"a row percent of zero, which is a share and not a missing one",
		{ shareType: "percent", shareValue: 100 },
		{ shareType: "percent", shareValue: 0, amount: 1000 },
		0
	],
	[
		"a row fixed share of zero, which is a share and not a missing one",
		{ shareType: "percent", shareValue: 100 },
		{ shareType: "fixed", shareValue: 0, amount: 1000 },
		0
	],
	[
		"a row percent of 100 over a fixed section share",
		{ shareType: "fixed", shareValue: 10 },
		{ shareType: "percent", shareValue: 100, amount: 1000 },
		1000
	],
	[
		"a row fixed share capped at the amount",
		{ shareType: "percent", shareValue: 10 },
		{ shareType: "fixed", shareValue: 5000, amount: 1000 },
		1000
	]
];

interface StoredShare {
	shareType?: "percent" | "fixed";
	shareValue?: number;
}

const INVALID_SHARE_PATCHES: [string, StoredShare, Record<string, unknown>][] =
	[
		["only a type on a row without share", {}, { shareType: "percent" }],
		["only a value on a row without share", {}, { shareValue: 50 }],
		[
			"a value above 100 on a percent row",
			{ shareType: "percent", shareValue: 50 },
			{ shareValue: 150 }
		],
		[
			"a switch to percent on a fixed row with a value above 100",
			{ shareType: "fixed", shareValue: 150_000 },
			{ shareType: "percent" }
		],
		[
			"a type null alone on a row that has a share",
			{ shareType: "percent", shareValue: 50 },
			{ shareType: null }
		],
		[
			"a value null alone on a row that has a share",
			{ shareType: "percent", shareValue: 50 },
			{ shareValue: null }
		],
		[
			"101 percent",
			{ shareType: "fixed", shareValue: 10 },
			{ shareType: "percent", shareValue: 101 }
		],
		[
			"a type with a null value",
			{ shareType: "fixed", shareValue: 10 },
			{ shareType: "percent", shareValue: null }
		],
		[
			"a null type with a value",
			{ shareType: "fixed", shareValue: 10 },
			{ shareType: null, shareValue: 10 }
		]
	];

interface ItemSeed {
	amount: number;
	shareType?: "percent" | "fixed";
	shareValue?: number;
}

const ROW_WITH_ITEMS_SHARE_CASES: [string, ItemSeed[], number[], number][] = [
	[
		"items with no share, a percent and a fixed share",
		[
			{ amount: 1000 },
			{ amount: 500, shareType: "percent", shareValue: 50 },
			{ amount: -400, shareType: "fixed", shareValue: 100 }
		],
		[1000, 250, -100],
		1150
	],
	[
		"percents rounded away from zero in each item",
		[
			{ amount: 5, shareType: "percent", shareValue: 50 },
			{ amount: 7, shareType: "percent", shareValue: 50 },
			{ amount: -5, shareType: "percent", shareValue: 50 }
		],
		[3, 4, -3],
		4
	],
	[
		"fixed shares capped at each item with its sign",
		[
			{ amount: 100, shareType: "fixed", shareValue: 500 },
			{ amount: -100, shareType: "fixed", shareValue: 500 },
			{ amount: 300, shareType: "fixed", shareValue: 50 }
		],
		[100, -100, 50],
		50
	],
	[
		"a share of zero in an item, which is not a missing share",
		[
			{ amount: 1000, shareType: "percent", shareValue: 0 },
			{ amount: 1000, shareType: "fixed", shareValue: 0 },
			{ amount: 1000 }
		],
		[0, 0, 1000],
		1000
	],
	[
		"an exact percent of a huge item",
		[
			{
				amount: 9_007_199_254_740_990,
				shareType: "percent",
				shareValue: 10
			}
		],
		[900_719_925_474_099],
		900_719_925_474_099
	],
	[
		"two huge items with no share",
		[{ amount: 4_503_599_627_370_495 }, { amount: 4_503_599_627_370_495 }],
		[4_503_599_627_370_495, 4_503_599_627_370_495],
		9_007_199_254_740_990
	]
];

interface ItemBody {
	id: string;
	description: string;
	amount: number;
	shareType: string | null;
	shareValue: number | null;
	myShare: number;
	date: string;
}

interface TransactionBody {
	id: string;
	sectionId: string;
	description: string;
	amount: number;
	shareType: string | null;
	shareValue: number | null;
	myShare: number;
	paid: boolean;
	paidAt: string | null;
	sortOrder: number;
	notes: string | null;
	items: ItemBody[];
}

useTestApp();

function transactionsPath(
	year: number | string,
	month: number | string
): string {
	return `/v1/periods/${year}/${month}/transactions`;
}

function transactionPath(
	year: number | string,
	month: number | string,
	id: string
): string {
	return `${transactionsPath(year, month)}/${id}`;
}

function validBody(sectionId: string, overrides: Record<string, unknown> = {}) {
	return {
		sectionId,
		description: "Arriendo",
		amount: 950_000,
		...overrides
	};
}

async function getTransactions(
	authorization: string,
	year: number | string = YEAR,
	month: number | string = MONTH
) {
	return await api()
		.get(transactionsPath(year, month))
		.set("Authorization", authorization);
}

async function postTransaction(
	authorization: string,
	body: unknown,
	year: number | string = YEAR,
	month: number | string = MONTH
) {
	return await api()
		.post(transactionsPath(year, month))
		.set("Authorization", authorization)
		.send(body as object);
}

async function patchTransaction(
	authorization: string,
	id: string,
	body: unknown,
	year: number | string = YEAR,
	month: number | string = MONTH
) {
	return await api()
		.patch(transactionPath(year, month, id))
		.set("Authorization", authorization)
		.send(body as object);
}

async function deleteTransaction(
	authorization: string,
	id: string,
	year: number | string = YEAR,
	month: number | string = MONTH
) {
	return await api()
		.delete(transactionPath(year, month, id))
		.set("Authorization", authorization);
}

async function postItem(
	authorization: string,
	transactionId: string,
	body: unknown
) {
	return await api()
		.post(`${transactionPath(YEAR, MONTH, transactionId)}/items`)
		.set("Authorization", authorization)
		.send(body as object);
}

function idsOf(response: { body: unknown }): string[] {
	return (response.body as TransactionBody[]).map(({ id }) => id);
}

function idEndingIn(sequence: number): string {
	return `00000000-0000-4000-8000-${sequence.toString(16).padStart(12, "0")}`;
}

function at(time: string): Date {
	return new Date(`2026-09-01T${time}.000Z`);
}

function withSession(request: Test, authorization?: string): Test {
	return authorization === undefined
		? request
		: request.set("Authorization", authorization);
}

describe("session on every transactions endpoint", () => {
	const ENDPOINTS: [string, (authorization?: string) => Test][] = [
		[
			"GET list",
			authorization =>
				withSession(
					api().get(transactionsPath(YEAR, MONTH)),
					authorization
				)
		],
		[
			"POST create",
			authorization =>
				withSession(
					api().post(transactionsPath(YEAR, MONTH)),
					authorization
				).send(validBody(UNKNOWN_ID))
		],
		[
			"PATCH update",
			authorization =>
				withSession(
					api().patch(transactionPath(YEAR, MONTH, UNKNOWN_ID)),
					authorization
				).send({})
		],
		[
			"DELETE remove",
			authorization =>
				withSession(
					api().delete(transactionPath(YEAR, MONTH, UNKNOWN_ID)),
					authorization
				)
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

	it.each(ENDPOINTS)(
		"rejects %s with the token of a deactivated user",
		async (_label, send) => {
			const { user, authorization } = await setupMonth();
			await usersRepository().softDelete(user.id);

			expectError(await send(authorization), 401, "UNAUTHORIZED");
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
			.get(transactionsPath(YEAR, MONTH))
			.set("Authorization", header);

		expectError(response, 401, "UNAUTHORIZED");
	});
});

describe("roles on the transactions endpoints", () => {
	it.each([
		["a regular user", false],
		["an admin", true]
	])(
		"lets %s list, create, edit and delete their own rows",
		async (_label, isAdmin) => {
			const { authorization, periodId } = await setupMonth({ isAdmin });
			const section = await createSection(periodId);
			const existing = await createTransaction(section.id);

			const listed = await getTransactions(authorization);
			const created = await postTransaction(
				authorization,
				validBody(section.id)
			);
			const edited = await patchTransaction(authorization, existing.id, {
				description: "Editado"
			});
			const deleted = await deleteTransaction(authorization, existing.id);

			expect(listed.status).toBe(200);
			expect(created.status).toBe(201);
			expect(edited.status).toBe(200);
			expect(deleted.status).toBe(204);
		}
	);

	it.each([
		["a regular user", false],
		["an admin", true]
	])(
		"answers 404 to %s for the rows of another user and keeps them",
		async (_label, isAdmin) => {
			const { authorization } = await createUserWithSession({ isAdmin });
			const other = await setupTransaction();

			const listed = await getTransactions(authorization);
			const edited = await patchTransaction(
				authorization,
				other.transaction.id,
				{ description: "Ajeno" }
			);
			const deleted = await deleteTransaction(
				authorization,
				other.transaction.id
			);

			expectError(listed, 404, "PERIOD_NOT_FOUND");
			expectError(edited, 404, "PERIOD_NOT_FOUND");
			expectError(deleted, 404, "PERIOD_NOT_FOUND");
			expect(
				(await transactionById(other.transaction.id))?.description
			).toBe("Arriendo");
		}
	);
});

describe("GET /v1/periods/:year/:month/transactions", () => {
	it("returns an empty list for a month without rows", async () => {
		const { authorization, periodId } = await setupMonth();
		await createSection(periodId);

		const response = await getTransactions(authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual([]);
	});

	it("returns each row with exactly the documented fields", async () => {
		const { authorization, section, transaction } = await setupTransaction({
			description: "Arriendo",
			amount: 950_000,
			shareType: "percent",
			shareValue: 50,
			paid: true,
			paidAt: new Date("2026-09-05T22:10:00.000Z"),
			sortOrder: 2,
			notes: "Depto del centro"
		});

		const response = await getTransactions(authorization);

		expect(response.status).toBe(200);
		const [body] = response.body as TransactionBody[];
		expect(keysOf(body)).toEqual(TRANSACTION_RESPONSE_KEYS);
		expect(body).toEqual({
			id: transaction.id,
			sectionId: section.id,
			description: "Arriendo",
			amount: 950_000,
			shareType: "percent",
			shareValue: 50,
			myShare: 475_000,
			paid: true,
			paidAt: "2026-09-05T22:10:00.000Z",
			sortOrder: 2,
			notes: "Depto del centro",
			items: []
		});
	});

	it("returns a row without share, payment or notes with nulls", async () => {
		const { authorization, transaction } = await setupTransaction();

		const response = await getTransactions(authorization);

		expect((response.body as TransactionBody[])[0]).toEqual({
			id: transaction.id,
			sectionId: expect.any(String) as string,
			description: "Arriendo",
			amount: 950_000,
			shareType: null,
			shareValue: null,
			myShare: 950_000,
			paid: false,
			paidAt: null,
			sortOrder: 0,
			notes: null,
			items: []
		});
	});

	it("returns the items of each row with exactly the documented fields", async () => {
		const { authorization, transaction } = await setupTransaction({
			amount: 45_990
		});
		const item = await createTransactionItem(transaction.id, {
			description: "Supermercado",
			amount: 45_990,
			shareType: "percent",
			shareValue: 50,
			date: "2026-09-03"
		});

		const response = await getTransactions(authorization);

		const [body] = response.body as TransactionBody[];
		expect(keysOf(body.items[0])).toEqual(ITEM_RESPONSE_KEYS);
		expect(body.items).toEqual([
			{
				id: item.id,
				description: "Supermercado",
				amount: 45_990,
				shareType: "percent",
				shareValue: 50,
				myShare: 22_995,
				date: "2026-09-03"
			}
		]);
	});

	it("returns an item with no share with nulls and its whole amount", async () => {
		const { authorization, transaction } = await setupTransaction({
			amount: 1200
		});
		await createTransactionItem(transaction.id, { amount: 1200 });

		const response = await getTransactions(authorization);

		const [body] = response.body as TransactionBody[];
		expect(body.items[0]).toMatchObject({
			shareType: null,
			shareValue: null,
			myShare: 1200
		});
	});

	it("lists the rows of every section of the month mixed together", async () => {
		const { authorization, periodId } = await setupMonth();
		const income = await createSection(periodId, { type: "income" });
		const expense = await createSection(periodId, { type: "expense" });
		const salary = await createTransaction(income.id, {
			description: "Sueldo",
			sortOrder: 0,
			createdAt: at("10:00:00")
		});
		const rent = await createTransaction(expense.id, {
			description: "Arriendo",
			sortOrder: 1,
			createdAt: at("09:00:00")
		});

		const response = await getTransactions(authorization);

		expect(idsOf(response)).toEqual([salary.id, rent.id]);
		expect(
			(response.body as TransactionBody[]).map(
				({ sectionId }) => sectionId
			)
		).toEqual([income.id, expense.id]);
	});

	describe("order", () => {
		it("sorts by sortOrder over all the sections and then by creation", async () => {
			const { authorization, periodId } = await setupMonth();
			const first = await createSection(periodId, { code: "primera" });
			const second = await createSection(periodId, { code: "segunda" });
			const tiedLater = await createTransaction(second.id, {
				sortOrder: 1,
				createdAt: at("11:00:00")
			});
			const last = await createTransaction(first.id, {
				sortOrder: 2,
				createdAt: at("08:00:00")
			});
			const tiedEarlier = await createTransaction(first.id, {
				sortOrder: 1,
				createdAt: at("10:00:00")
			});
			const top = await createTransaction(second.id, {
				sortOrder: 0,
				createdAt: at("12:00:00")
			});

			const response = await getTransactions(authorization);

			expect(idsOf(response)).toEqual([
				top.id,
				tiedEarlier.id,
				tiedLater.id,
				last.id
			]);
		});

		it("sorts by id when sortOrder and createdAt are the same", async () => {
			const { authorization, periodId } = await setupMonth();
			const section = await createSection(periodId);
			const sameInstant = at("10:00:00");
			const third = await createTransaction(section.id, {
				id: idEndingIn(3),
				createdAt: sameInstant
			});
			const first = await createTransaction(section.id, {
				id: idEndingIn(1),
				createdAt: sameInstant
			});
			const second = await createTransaction(section.id, {
				id: idEndingIn(2),
				createdAt: sameInstant
			});
			const laterWithSmallestId = await createTransaction(section.id, {
				id: idEndingIn(0xa),
				createdAt: at("10:00:01")
			});

			const response = await getTransactions(authorization);

			expect(idsOf(response)).toEqual([
				first.id,
				second.id,
				third.id,
				laterWithSmallestId.id
			]);
		});

		it("sorts the items of a row by date, then creation, then id", async () => {
			const { authorization, transaction } = await setupTransaction({
				amount: 5
			});
			const sameInstant = at("10:00:00");
			const tiedSecond = await createTransactionItem(transaction.id, {
				id: idEndingIn(5),
				date: "2026-09-20",
				createdAt: sameInstant
			});
			const tiedFirst = await createTransactionItem(transaction.id, {
				id: idEndingIn(4),
				date: "2026-09-20",
				createdAt: sameInstant
			});
			const sameDateLater = await createTransactionItem(transaction.id, {
				id: idEndingIn(1),
				date: "2026-09-10",
				createdAt: at("11:00:00")
			});
			const sameDateEarlier = await createTransactionItem(
				transaction.id,
				{
					id: idEndingIn(9),
					date: "2026-09-10",
					createdAt: at("10:00:00")
				}
			);
			const earliestDate = await createTransactionItem(transaction.id, {
				id: idEndingIn(8),
				date: "2026-08-31",
				createdAt: at("12:00:00")
			});

			const response = await getTransactions(authorization);

			const [body] = response.body as TransactionBody[];
			expect(body.items.map(({ id }) => id)).toEqual([
				earliestDate.id,
				sameDateEarlier.id,
				sameDateLater.id,
				tiedFirst.id,
				tiedSecond.id
			]);
		});
	});

	describe("myShare", () => {
		it.each(ROW_SHARE_CASES)(
			"computes %s",
			async (_label, sectionShare, rowOverrides, expected) => {
				const { authorization } = await setupTransaction(
					rowOverrides,
					sectionShare
				);

				const response = await getTransactions(authorization);

				expect((response.body as TransactionBody[])[0].myShare).toBe(
					expected
				);
			}
		);

		it.each(ROW_WITH_ITEMS_SHARE_CASES)(
			"adds up the share of each item for %s and ignores the share of the row and the section",
			async (_label, items, itemShares, rowShare) => {
				const { authorization, transaction } = await setupTransaction(
					{
						amount: items.reduce(
							(sum, { amount }) => sum + amount,
							0
						),
						shareType: "fixed",
						shareValue: 1
					},
					{ shareType: "percent", shareValue: 10 }
				);
				for (const [index, item] of items.entries())
					await createTransactionItem(transaction.id, {
						...item,
						date: `2026-09-0${index + 1}`
					});

				const response = await getTransactions(authorization);

				const [body] = response.body as TransactionBody[];
				expect(body.myShare).toBe(rowShare);
				expect(body.items.map(({ myShare }) => myShare)).toEqual(
					itemShares
				);
			}
		);

		it("gives each item the share of its own amount", async () => {
			const { authorization, transaction } = await setupTransaction({
				amount: 1500
			});
			const whole = await createTransactionItem(transaction.id, {
				amount: 1000,
				date: "2026-09-01"
			});
			const half = await createTransactionItem(transaction.id, {
				amount: 500,
				shareType: "percent",
				shareValue: 50,
				date: "2026-09-02"
			});

			const response = await getTransactions(authorization);

			const [body] = response.body as TransactionBody[];
			expect(body.items).toEqual([
				expect.objectContaining({ id: whole.id, myShare: 1000 }),
				expect.objectContaining({ id: half.id, myShare: 250 })
			]);
		});

		it("follows the share of the section when it changes and the row has none of its own", async () => {
			const { authorization, section } = await setupTransaction(
				{ amount: 1000 },
				{ shareType: "percent", shareValue: 100 }
			);
			await api()
				.patch(`/v1/periods/${YEAR}/${MONTH}/sections/${section.id}`)
				.set("Authorization", authorization)
				.send({ shareType: "fixed", shareValue: 300 })
				.expect(200);

			const response = await getTransactions(authorization);

			expect((response.body as TransactionBody[])[0].myShare).toBe(300);
		});

		it("keeps the share of the row when the share of the section changes", async () => {
			const { authorization, section } = await setupTransaction({
				amount: 1000,
				shareType: "percent",
				shareValue: 10
			});
			await api()
				.patch(`/v1/periods/${YEAR}/${MONTH}/sections/${section.id}`)
				.set("Authorization", authorization)
				.send({ shareType: "fixed", shareValue: 300 })
				.expect(200);

			const response = await getTransactions(authorization);

			expect((response.body as TransactionBody[])[0].myShare).toBe(100);
		});
	});

	describe("scope", () => {
		it("does not list the rows of other months", async () => {
			const { user, authorization, periodId } = await setupMonth();
			const otherPeriod = await createPeriod(user.id, YEAR, MONTH + 1);
			const own = await createTransaction(
				(await createSection(periodId)).id
			);
			await createTransaction((await createSection(otherPeriod.id)).id);

			const response = await getTransactions(authorization);

			expect(idsOf(response)).toEqual([own.id]);
		});

		it("does not list the rows of the same month of another user", async () => {
			const { authorization, periodId } = await setupMonth();
			const own = await createTransaction(
				(await createSection(periodId)).id
			);
			await setupAnotherUserTransaction();

			const response = await getTransactions(authorization);

			expect(idsOf(response)).toEqual([own.id]);
		});

		it("answers 404 when the month does not exist", async () => {
			const { authorization } = await setupMonth();

			expectError(
				await getTransactions(authorization, YEAR, MONTH + 1),
				404,
				"PERIOD_NOT_FOUND"
			);
		});

		it("answers 404 for the month of another user, without revealing it", async () => {
			const { authorization } = await createUserWithSession();
			await setupAnotherUserTransaction();

			const response = await getTransactions(authorization);

			expectError(response, 404, "PERIOD_NOT_FOUND");
		});

		it.each(INVALID_MONTHS)("answers 400 for the month %p", async month => {
			const { authorization } = await setupMonth();

			expectError(await getTransactions(authorization, YEAR, month), 400);
		});

		it.each(INVALID_YEARS)("answers 400 for the year %p", async year => {
			const { authorization } = await setupMonth();

			expectError(await getTransactions(authorization, year, MONTH), 400);
		});
	});
});

describe("GET /v1/periods/:year/:month/transactions with unexpected input", () => {
	it.each([
		["the month 00", "00", "INVALID_PERIOD"],
		["the month 9.0", "9.0", "BAD_REQUEST"],
		["a month with a plus sign", "+9", "BAD_REQUEST"],
		["a hexadecimal month", "0x9", "BAD_REQUEST"],
		["a month in exponent notation", "9e0", "BAD_REQUEST"],
		["a month with an encoded space", "%209", "BAD_REQUEST"],
		["a month in Arabic-Indic digits", "%D9%A9", "BAD_REQUEST"]
	])("answers 400 for %s", async (_, month, code) => {
		const { authorization } = await setupTransaction();

		expectError(
			await getTransactions(authorization, YEAR, month),
			400,
			code
		);
	});

	it("reads the month 09 as September and the year 02026 as 2026", async () => {
		const { authorization, transaction } = await setupTransaction();

		const response = await getTransactions(authorization, "02026", "09");

		expect(response.status).toBe(200);
		expect(idsOf(response)).toEqual([transaction.id]);
	});

	it("lists the rows with a trailing slash", async () => {
		const { authorization, transaction } = await setupTransaction();

		const response = await api()
			.get(`${transactionsPath(YEAR, MONTH)}/`)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(idsOf(response)).toEqual([transaction.id]);
	});

	it("ignores query params that try to pick the month or the rows of another user", async () => {
		const { authorization, transaction } = await setupTransaction();
		const other = await setupAnotherUserTransaction();

		const response = await api()
			.get(transactionsPath(YEAR, MONTH))
			.query({
				periodId: other.periodId,
				userId: other.user.id,
				sectionId: other.section.id
			})
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(idsOf(response)).toEqual([transaction.id]);
	});

	it("answers 400 for the id of the period in place of the year", async () => {
		const { authorization, periodId } = await setupMonth();

		const response = await getTransactions(authorization, periodId, MONTH);

		expectError(response, 400, "BAD_REQUEST");
	});

	it("answers 404 for the rows of a month another tab just deleted", async () => {
		const { authorization } = await setupTransaction();
		await deletePeriod(authorization);

		const response = await getTransactions(authorization);

		expectError(response, 404, "PERIOD_NOT_FOUND");
	});

	it("stops listing a row another tab just deleted", async () => {
		const { authorization, transaction } = await setupTransaction();
		await deleteTransaction(authorization, transaction.id);

		const response = await getTransactions(authorization);

		expect(response.body).toEqual([]);
	});

	it("stops listing the rows of a section another tab just emptied and deleted", async () => {
		const { authorization, section, transaction } =
			await setupTransaction();
		await deleteTransaction(authorization, transaction.id);
		await api()
			.delete(`/v1/periods/${YEAR}/${MONTH}/sections/${section.id}`)
			.set("Authorization", authorization)
			.expect(204);

		const response = await getTransactions(authorization);

		expect(response.body).toEqual([]);
	});

	it("rejects the token of a user deactivated meanwhile", async () => {
		const { user, authorization } = await setupTransaction();
		await usersRepository().softDelete(user.id);

		expectError(await getTransactions(authorization), 401, "UNAUTHORIZED");
	});

	it("keeps listing after the admin role is removed meanwhile", async () => {
		const { user, authorization } = await setupTransaction(
			{},
			{},
			{ isAdmin: true }
		);
		await usersRepository().update(user.id, { isAdmin: false });

		const response = await getTransactions(authorization);

		expect(response.status).toBe(200);
		expect(response.body).toHaveLength(1);
	});

	it("keeps listing with the same token after the password is reset meanwhile", async () => {
		const { user, authorization } = await setupTransaction();
		await resetPasswordOf(user.id);

		const response = await getTransactions(authorization);

		expect(response.status).toBe(200);
		expect(response.body).toHaveLength(1);
	});

	it("lists the same rows on two parallel requests", async () => {
		const { authorization, transaction } = await setupTransaction();

		const responses = await Promise.all([
			getTransactions(authorization),
			getTransactions(authorization)
		]);

		expect(responses.map(response => idsOf(response))).toEqual([
			[transaction.id],
			[transaction.id]
		]);
	});
});

describe("POST /v1/periods/:year/:month/transactions", () => {
	describe("creating", () => {
		it("creates a row with the defaults and persists it", async () => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id)
			);

			expect(response.status).toBe(201);
			expect(keysOf(response.body)).toEqual(TRANSACTION_RESPONSE_KEYS);
			expect(response.body).toEqual({
				id: expect.any(String) as string,
				sectionId: section.id,
				description: "Arriendo",
				amount: 950_000,
				shareType: null,
				shareValue: null,
				myShare: 950_000,
				paid: false,
				paidAt: null,
				sortOrder: 0,
				notes: null,
				items: []
			});
			const stored = await transactionById(
				(response.body as TransactionBody).id
			);
			expect(stored).toMatchObject({
				sectionId: section.id,
				description: "Arriendo",
				amount: 950_000,
				shareType: null,
				shareValue: null,
				paid: false,
				paidAt: null,
				sortOrder: 0,
				notes: null
			});
		});

		it("creates a row with every field sent", async () => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(authorization, {
				sectionId: section.id,
				description: "Supermercado",
				amount: -45_990,
				shareType: "fixed",
				shareValue: 10_000,
				paid: true,
				notes: "Compra grande",
				sortOrder: 4
			});

			expect(response.status).toBe(201);
			expect(response.body).toEqual({
				id: expect.any(String) as string,
				sectionId: section.id,
				description: "Supermercado",
				amount: -45_990,
				shareType: "fixed",
				shareValue: 10_000,
				myShare: -10_000,
				paid: true,
				paidAt: expect.any(String) as string,
				sortOrder: 4,
				notes: "Compra grande",
				items: []
			});
			expect(
				await transactionById((response.body as TransactionBody).id)
			).toMatchObject({
				description: "Supermercado",
				amount: -45_990,
				shareType: "fixed",
				shareValue: 10_000,
				paid: true,
				notes: "Compra grande",
				sortOrder: 4
			});
		});

		it("creates the row in the section sent among several of the month", async () => {
			const { authorization, periodId } = await setupMonth();
			await createSection(periodId, { code: "primera" });
			const target = await createSection(periodId, { code: "segunda" });

			const response = await postTransaction(
				authorization,
				validBody(target.id)
			);

			expect(response.status).toBe(201);
			expect((response.body as TransactionBody).sectionId).toBe(
				target.id
			);
		});

		it("accepts the id of the section in uppercase", async () => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id.toUpperCase())
			);

			expect(response.status).toBe(201);
			expect((response.body as TransactionBody).sectionId).toBe(
				section.id
			);
		});

		it("applies the share of the section to myShare", async () => {
			const { authorization, section } = await setupSection({
				shareType: "percent",
				shareValue: 50
			});

			const response = await postTransaction(
				authorization,
				validBody(section.id, { amount: 100_001 })
			);

			expect((response.body as TransactionBody).myShare).toBe(50_001);
		});

		it("applies the share of the row over the share of the section", async () => {
			const { authorization, section } = await setupSection({
				shareType: "percent",
				shareValue: 50
			});

			const response = await postTransaction(
				authorization,
				validBody(section.id, {
					amount: 1000,
					shareType: "fixed",
					shareValue: 300
				})
			);

			expect((response.body as TransactionBody).myShare).toBe(300);
		});

		it("lists the new row in the month", async () => {
			const { authorization, section } = await setupSection();

			const created = await postTransaction(
				authorization,
				validBody(section.id)
			);

			expect(idsOf(await getTransactions(authorization))).toEqual([
				(created.body as TransactionBody).id
			]);
		});

		it.each([0, 1, -1, 950_000, MAX_AMOUNT, -MAX_AMOUNT])(
			"accepts the amount %p and stores it exactly",
			async amount => {
				const { authorization, section } = await setupSection();

				const response = await postTransaction(
					authorization,
					validBody(section.id, { amount })
				);

				expect(response.status).toBe(201);
				expect((response.body as TransactionBody).amount).toBe(amount);
				expect(
					(
						await transactionById(
							(response.body as TransactionBody).id
						)
					)?.amount
				).toBe(amount);
			}
		);
	});

	describe("paid", () => {
		it("sets paidAt to the current time when it is created as paid", async () => {
			const { authorization, section } = await setupSection();
			const before = Date.now();

			const response = await postTransaction(
				authorization,
				validBody(section.id, { paid: true })
			);

			const after = Date.now();
			const { id, paid, paidAt } = response.body as TransactionBody;
			expect(response.status).toBe(201);
			expect(paid).toBe(true);
			expect(Date.parse(paidAt ?? "")).toBeGreaterThanOrEqual(
				before - CLOCK_TOLERANCE_MS
			);
			expect(Date.parse(paidAt ?? "")).toBeLessThanOrEqual(
				after + CLOCK_TOLERANCE_MS
			);
			expect((await transactionById(id))?.paidAt?.toISOString()).toBe(
				paidAt
			);
		});

		it("leaves paidAt null when it is created as not paid", async () => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id, { paid: false })
			);

			expect(response.body).toMatchObject({ paid: false, paidAt: null });
		});

		it("answers 422 for a paidAt in the body, which the server sets", async () => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id, {
					paid: true,
					paidAt: "2020-01-01T00:00:00.000Z"
				})
			);

			expectUnknownFields(response, ["paidAt"]);
			expect(await countOf(Transaction)).toBe(0);
		});
	});

	describe("description and notes", () => {
		it("trims the description and the notes", async () => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id, {
					description: "   Arriendo \t",
					notes: "  nota  "
				})
			);

			expect(response.status).toBe(201);
			expect(response.body).toMatchObject({
				description: "Arriendo",
				notes: "nota"
			});
			expect(
				await transactionById((response.body as TransactionBody).id)
			).toMatchObject({
				description: "Arriendo",
				notes: "nota"
			});
		});

		it("accepts notes null as no notes", async () => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id, { notes: null })
			);

			expect(response.status).toBe(201);
			expect((response.body as TransactionBody).notes).toBeNull();
		});

		it("accepts a description of 200 characters and rejects one of 201", async () => {
			const { authorization, section } = await setupSection();

			const accepted = await postTransaction(
				authorization,
				validBody(section.id, {
					description: "a".repeat(MAX_DESCRIPTION_LENGTH)
				})
			);
			const rejected = await postTransaction(
				authorization,
				validBody(section.id, {
					description: "a".repeat(MAX_DESCRIPTION_LENGTH + 1)
				})
			);

			expect(accepted.status).toBe(201);
			expectValidationError(rejected, ["description"]);
			expect(await countOf(Transaction)).toBe(1);
		});

		it("measures the 200 characters of the description after trimming", async () => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id, {
					description: `  ${"a".repeat(MAX_DESCRIPTION_LENGTH)}  `
				})
			);

			expect(response.status).toBe(201);
		});

		it("counts characters and not bytes: accepts 200 ñ and rejects 201", async () => {
			const { authorization, section } = await setupSection();

			const accepted = await postTransaction(
				authorization,
				validBody(section.id, {
					description: "ñ".repeat(MAX_DESCRIPTION_LENGTH)
				})
			);
			const rejected = await postTransaction(
				authorization,
				validBody(section.id, {
					description: "ñ".repeat(MAX_DESCRIPTION_LENGTH + 1)
				})
			);

			expect(accepted.status).toBe(201);
			expectValidationError(rejected, ["description"]);
		});

		it("counts each emoji as one character: accepts 200 and rejects 201", async () => {
			const { authorization, section } = await setupSection();
			const atLimit = `a${"😀".repeat(MAX_DESCRIPTION_LENGTH - 1)}`;

			const accepted = await postTransaction(
				authorization,
				validBody(section.id, { description: atLimit })
			);
			const rejected = await postTransaction(
				authorization,
				validBody(section.id, { description: `${atLimit}😀` })
			);

			expect(accepted.status).toBe(201);
			expect((accepted.body as TransactionBody).description).toBe(
				atLimit
			);
			expectValidationError(rejected, ["description"]);
		});

		it("accepts notes of 2000 characters and rejects 2001", async () => {
			const { authorization, section } = await setupSection();

			const accepted = await postTransaction(
				authorization,
				validBody(section.id, { notes: "n".repeat(MAX_NOTES_LENGTH) })
			);
			const rejected = await postTransaction(
				authorization,
				validBody(section.id, {
					notes: "n".repeat(MAX_NOTES_LENGTH + 1)
				})
			);

			expect(accepted.status).toBe(201);
			expectValidationError(rejected, ["notes"]);
			expect(await countOf(Transaction)).toBe(1);
		});

		it("measures the 2000 characters of the notes after trimming", async () => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id, {
					notes: ` ${"n".repeat(MAX_NOTES_LENGTH)} `
				})
			);

			expect(response.status).toBe(201);
		});

		it.each([
			"A",
			"9",
			"ñ",
			"¡Hola!",
			"$ 15.000 luz",
			"Привет",
			"日本語",
			"🏠 Casa"
		])(
			"accepts the description %p, which has a letter or a number",
			async description => {
				const { authorization, section } = await setupSection();

				const response = await postTransaction(
					authorization,
					validBody(section.id, { description })
				);

				expect(response.status).toBe(201);
				expect((response.body as TransactionBody).description).toBe(
					description
				);
			}
		);

		it("stores SQL and HTML text literally", async () => {
			const { authorization, section } = await setupSection();
			const sql = "Robert'); DROP TABLE transactions;--";
			const html = "<script>alert(1)</script>";

			const sqlResponse = await postTransaction(
				authorization,
				validBody(section.id, {
					description: sql,
					notes: "' OR 1=1 --"
				})
			);
			const htmlResponse = await postTransaction(
				authorization,
				validBody(section.id, {
					description: html,
					notes: "<b>negrita</b>"
				})
			);

			expect(sqlResponse.body).toMatchObject({
				description: sql,
				notes: "' OR 1=1 --"
			});
			expect(htmlResponse.body).toMatchObject({
				description: html,
				notes: "<b>negrita</b>"
			});
			expect(
				(await getTransactions(authorization)).body as TransactionBody[]
			).toHaveLength(2);
		});

		it("keeps line breaks, tabs and double spaces inside the text", async () => {
			const { authorization, section } = await setupSection();
			const description = "Arriendo\r\n  depto\tcentro";
			const notes = "linea 1\nlinea 2\n\n  linea 4";

			const response = await postTransaction(
				authorization,
				validBody(section.id, { description, notes })
			);

			expect(response.status).toBe(201);
			expect(response.body).toMatchObject({ description, notes });
			expect(
				await transactionById((response.body as TransactionBody).id)
			).toMatchObject({
				description,
				notes
			});
		});

		it("keeps the case, the accents and the ñ as they were written", async () => {
			const { authorization, section } = await setupSection();
			const description = "ÑANDÚ Pingüino ÁÉÍÓÚ";

			const response = await postTransaction(
				authorization,
				validBody(section.id, { description })
			);

			expect((response.body as TransactionBody).description).toBe(
				description
			);
		});

		it("answers 422 for a description or notes with the null character", async () => {
			const { authorization, section } = await setupSection();

			const descriptionResponse = await postTransaction(
				authorization,
				validBody(section.id, { description: "ab\u0000cd" })
			);
			const notesResponse = await postTransaction(
				authorization,
				validBody(section.id, { notes: "ab\u0000cd" })
			);

			expectValidationError(descriptionResponse, ["description"]);
			expectValidationError(notesResponse, ["notes"]);
			expect(await countOf(Transaction)).toBe(0);
		});
	});

	describe("share", () => {
		it("accepts both fields null as a row that uses the share of the section", async () => {
			const { authorization, section } = await setupSection({
				shareType: "percent",
				shareValue: 50
			});

			const response = await postTransaction(
				authorization,
				validBody(section.id, {
					amount: 1000,
					shareType: null,
					shareValue: null
				})
			);

			expect(response.status).toBe(201);
			expect(response.body).toMatchObject({
				shareType: null,
				shareValue: null,
				myShare: 500
			});
		});

		it.each([0, 1, 50, 100])("accepts %p percent", async shareValue => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id, { shareType: "percent", shareValue })
			);

			expect(response.status).toBe(201);
			expect(response.body).toMatchObject({
				shareType: "percent",
				shareValue
			});
		});

		it.each([0, 150_000, 1_000_000_000, 2_147_483_648, MAX_AMOUNT])(
			"accepts the fixed amount %p and stores it exactly",
			async shareValue => {
				const { authorization, section } = await setupSection();

				const response = await postTransaction(
					authorization,
					validBody(section.id, { shareType: "fixed", shareValue })
				);

				expect(response.status).toBe(201);
				expect(response.body).toMatchObject({
					shareType: "fixed",
					shareValue
				});
				expect(
					(
						await transactionById(
							(response.body as TransactionBody).id
						)
					)?.shareValue
				).toBe(shareValue);
			}
		);

		it.each(INVALID_SHARES)(
			"answers 422 INVALID_SHARE for %s and stores nothing",
			async (_label, share) => {
				const { authorization, section } = await setupSection();

				const response = await postTransaction(
					authorization,
					validBody(section.id, share)
				);

				expectError(response, 422, "INVALID_SHARE");
				expect(await countOf(Transaction)).toBe(0);
			}
		);

		it("answers INVALID_SHARE with the Spanish message of the share error", async () => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id, { shareType: "percent", shareValue: 101 })
			);

			expect(response.body).toEqual({
				statusCode: 422,
				code: "INVALID_SHARE",
				message: "La parte no es válida para ese tipo de reparto"
			});
		});

		it.each(["percent", "fixed"])(
			"answers 422 VALIDATION_FAILED for a negative %s share",
			async shareType => {
				const { authorization, section } = await setupSection();

				const response = await postTransaction(
					authorization,
					validBody(section.id, { shareType, shareValue: -1 })
				);

				expectValidationError(response, ["shareValue"]);
			}
		);

		it("answers 422 and never 500 for a fixed share above the safe integers", async () => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id, {
					shareType: "fixed",
					shareValue: MAX_AMOUNT + 1
				})
			);

			expectValidationError(response, ["shareValue"]);
			expect(await countOf(Transaction)).toBe(0);
		});
	});

	describe("limits", () => {
		it.each([MAX_INT + 1, 1e20])(
			"answers 422 and never 500 for the sortOrder %p",
			async sortOrder => {
				const { authorization, section } = await setupSection();

				const response = await postTransaction(
					authorization,
					validBody(section.id, { sortOrder })
				);

				expectValidationError(response, ["sortOrder"]);
				expect(await countOf(Transaction)).toBe(0);
			}
		);

		it.each([0, 1, MAX_INT])(
			"accepts the sortOrder %p",
			async sortOrder => {
				const { authorization, section } = await setupSection();

				const response = await postTransaction(
					authorization,
					validBody(section.id, { sortOrder })
				);

				expect(response.status).toBe(201);
				expect((response.body as TransactionBody).sortOrder).toBe(
					sortOrder
				);
			}
		);

		it.each([MAX_AMOUNT + 1, -(MAX_AMOUNT + 1), 1e20, -1e20])(
			"answers 422 and never 500 for the amount %p",
			async amount => {
				const { authorization, section } = await setupSection();

				const response = await postTransaction(
					authorization,
					validBody(section.id, { amount })
				);

				expectValidationError(response, ["amount"]);
				expect(await countOf(Transaction)).toBe(0);
			}
		);
	});

	describe("invalid bodies", () => {
		const cases = Object.entries(CONTRACT_INVALID_VALUES).flatMap(
			([field, values]) =>
				values.map(value => [field, value] as [string, unknown])
		);

		it.each(cases)("answers 422 for %s = %j", async (field, value) => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id, { [field]: value })
			);

			expectValidationError(response, [field]);
			expect(await countOf(Transaction)).toBe(0);
		});

		it("answers 422 for an empty object, naming the required fields", async () => {
			const { authorization } = await setupSection();

			const response = await postTransaction(authorization, {});

			expectValidationError(response, [
				"sectionId",
				"description",
				"amount"
			]);
		});

		it.each(["sectionId", "description", "amount"])(
			"answers 422 for a missing %s",
			async field => {
				const { authorization, section } = await setupSection();
				const { [field]: _omitted, ...body } = validBody(
					section.id
				) as Record<string, unknown>;

				const response = await postTransaction(authorization, body);

				expectValidationError(response, [field]);
				expect(await countOf(Transaction)).toBe(0);
			}
		);

		it("answers 415 for a plain text body", async () => {
			const { authorization } = await setupSection();

			const response = await api()
				.post(transactionsPath(YEAR, MONTH))
				.set("Authorization", authorization)
				.set("Content-Type", "text/plain")
				.send("description=Arriendo&amount=950000");

			expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
		});

		it("answers 400 for a body that is not valid JSON", async () => {
			const { authorization } = await setupSection();

			const response = await api()
				.post(transactionsPath(YEAR, MONTH))
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("{description: 'Arriendo', amount:");

			expectError(response, 400, "BAD_REQUEST");
			expect(await countOf(Transaction)).toBe(0);
		});

		it.each(FORBIDDEN_FIELDS)(
			"answers 422 for the extra field %s",
			async (field, value) => {
				const { authorization, section } = await setupSection();

				const response = await postTransaction(
					authorization,
					validBody(section.id, { [field]: value })
				);

				expectUnknownFields(response, [field]);
				expect(await countOf(Transaction)).toBe(0);
			}
		);
	});

	describe("sections and ownership", () => {
		it("answers 404 SECTION_NOT_FOUND for an unknown section and stores nothing", async () => {
			const { authorization } = await setupMonth();

			const response = await postTransaction(
				authorization,
				validBody(UNKNOWN_ID)
			);

			expectError(response, 404, "SECTION_NOT_FOUND");
			expect(await countOf(Transaction)).toBe(0);
		});

		it("answers 404 SECTION_NOT_FOUND for a section of another month of the user and stores nothing", async () => {
			const { user, authorization } = await setupMonth();
			const otherPeriod = await createPeriod(user.id, YEAR, MONTH + 1);
			const otherMonthSection = await createSection(otherPeriod.id);

			const response = await postTransaction(
				authorization,
				validBody(otherMonthSection.id)
			);

			expectError(response, 404, "SECTION_NOT_FOUND");
			expect(await countOf(Transaction)).toBe(0);
		});

		it("answers 404 SECTION_NOT_FOUND for the section of another user in the same month and stores nothing", async () => {
			const { authorization } = await setupMonth();
			const other = await setupAnotherUserTransaction();

			const response = await postTransaction(
				authorization,
				validBody(other.section.id)
			);

			expectError(response, 404, "SECTION_NOT_FOUND");
			expect(await countOf(Transaction)).toBe(1);
		});

		it.each(ANOTHER_RESOURCE_KINDS.filter(kind => kind !== "section"))(
			"answers 404 SECTION_NOT_FOUND for the id of a %s as the section",
			async kind => {
				const { user, authorization, periodId } = await setupMonth();
				const section = await createSection(periodId);
				const row = await createTransaction(section.id);
				const item = await createTransactionItem(row.id);
				const other = await setupAnotherUserTransaction();
				const ids = {
					period: periodId,
					user: user.id,
					item: item.id,
					"another user transaction": other.transaction.id
				};

				const response = await postTransaction(
					authorization,
					validBody(ids[kind])
				);

				expectError(response, 404, "SECTION_NOT_FOUND");
				expect(await countOf(Transaction)).toBe(2);
			}
		);

		it("answers 404 PERIOD_NOT_FOUND when the month does not exist and stores nothing", async () => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id),
				YEAR,
				MONTH + 1
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
			expect(await countOf(Transaction)).toBe(0);
		});

		it("answers 404 PERIOD_NOT_FOUND for the month of another user and stores nothing", async () => {
			const { authorization } = await createUserWithSession();
			const other = await setupAnotherUserTransaction();

			const response = await postTransaction(
				authorization,
				validBody(other.section.id)
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
			expect(await countOf(Transaction)).toBe(1);
		});

		it("answers 404 PERIOD_NOT_FOUND to an admin for the month of another user", async () => {
			const { authorization } = await createUserWithSession({
				isAdmin: true
			});
			const other = await setupAnotherUserTransaction();

			const response = await postTransaction(
				authorization,
				validBody(other.section.id)
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
			expect(await countOf(Transaction)).toBe(1);
		});

		it.each(INVALID_MONTHS)("answers 400 for the month %p", async month => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id),
				YEAR,
				month
			);

			expectError(response, 400);
			expect(await countOf(Transaction)).toBe(0);
		});

		it.each(INVALID_YEARS)("answers 400 for the year %p", async year => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id),
				year,
				MONTH
			);

			expectError(response, 400);
			expect(await countOf(Transaction)).toBe(0);
		});
	});
});

describe("POST /v1/periods/:year/:month/transactions with unexpected input", () => {
	describe("repeated and parallel requests", () => {
		it("creates two rows for the same body sent twice as a double click", async () => {
			const { authorization, section } = await setupSection();

			const first = await postTransaction(
				authorization,
				validBody(section.id)
			);
			const second = await postTransaction(
				authorization,
				validBody(section.id)
			);

			expect(first.status).toBe(201);
			expect(second.status).toBe(201);
			expect((first.body as TransactionBody).id).not.toBe(
				(second.body as TransactionBody).id
			);
			expect(await countOf(Transaction)).toBe(2);
		});

		it("creates every row of five parallel posts", async () => {
			const { authorization, section } = await setupSection();

			const responses = await Promise.all(
				Array.from({ length: 5 }, (_, index) =>
					postTransaction(
						authorization,
						validBody(section.id, { description: `Fila ${index}` })
					)
				)
			);

			expect(responses.map(({ status }) => status)).toEqual([
				201, 201, 201, 201, 201
			]);
			const ids = responses.map(
				({ body }) => (body as TransactionBody).id
			);
			expect(new Set(ids).size).toBe(5);
			expect(await countOf(Transaction)).toBe(5);
		});

		it("never answers 500 when the month is deleted while the row is being created", async () => {
			const { authorization, section } = await setupSection();

			const [created, deleted] = await Promise.all([
				postTransaction(authorization, validBody(section.id)),
				api()
					.delete(`/v1/periods/${YEAR}/${MONTH}`)
					.set("Authorization", authorization)
			]);

			expect([201, 404]).toContain(created.status);
			expect(deleted.status).toBe(204);
			expect(await countOf(Transaction)).toBe(0);
		});

		it("never answers 500 when the section is deleted while the row is being created", async () => {
			const { authorization, section } = await setupSection();

			const [created, deleted] = await Promise.all([
				postTransaction(authorization, validBody(section.id)),
				api()
					.delete(
						`/v1/periods/${YEAR}/${MONTH}/sections/${section.id}`
					)
					.set("Authorization", authorization)
			]);

			expect([201, 404]).toContain(created.status);
			expect([204, 409]).toContain(deleted.status);
			const kept = created.status === 201 && deleted.status === 409;
			expect(await countOf(Transaction)).toBe(kept ? 1 : 0);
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
				const { authorization, section } = await setupSection();

				const response = await postTransaction(
					authorization,
					validBody(section.id, { [field]: value })
				);

				expectValidationError(response, [field]);
				expect(await countOf(Transaction)).toBe(0);
			}
		);

		it("answers 400 for a JSON null body and stores nothing", async () => {
			const { authorization } = await setupSection();

			const response = await api()
				.post(transactionsPath(YEAR, MONTH))
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("null");

			expectError(response, 400, "BAD_REQUEST");
			expect(await countOf(Transaction)).toBe(0);
		});

		it("answers 422 for a JSON array instead of an object", async () => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(authorization, [
				validBody(section.id)
			]);

			expectError(response, 422, "VALIDATION_FAILED");
			expect(await countOf(Transaction)).toBe(0);
		});

		it("answers 422 when the request has no body", async () => {
			const { authorization } = await setupSection();

			const response = await api()
				.post(transactionsPath(YEAR, MONTH))
				.set("Authorization", authorization);

			expectError(response, 422, "VALIDATION_FAILED");
		});

		it("answers 413 for a body over the size limit and stores nothing", async () => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id, { notes: "n".repeat(200_000) })
			);

			expectError(response, 413, "PAYLOAD_TOO_LARGE");
			expect(await countOf(Transaction)).toBe(0);
		});

		it("answers 422 for a prototype key in the body", async () => {
			const { authorization, section } = await setupSection();

			const response = await api()
				.post(transactionsPath(YEAR, MONTH))
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send(
					`{"sectionId":"${section.id}","description":"Arriendo","amount":1,"__proto__":{"paid":true}}`
				);

			expectError(response, 422, "VALIDATION_FAILED");
			expect(await countOf(Transaction)).toBe(0);
		});
	});

	describe("a month or a section deleted meanwhile", () => {
		it("answers 404 for a month another tab just deleted and stores nothing", async () => {
			const { authorization, section } = await setupSection();
			await deletePeriod(authorization);

			const response = await postTransaction(
				authorization,
				validBody(section.id)
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
			expect(await countOf(Transaction)).toBe(0);
		});

		it("answers 404 for a section another tab just deleted and stores nothing", async () => {
			const { authorization, section } = await setupSection();
			await api()
				.delete(`/v1/periods/${YEAR}/${MONTH}/sections/${section.id}`)
				.set("Authorization", authorization)
				.expect(204);

			const response = await postTransaction(
				authorization,
				validBody(section.id)
			);

			expectError(response, 404, "SECTION_NOT_FOUND");
			expect(await countOf(Transaction)).toBe(0);
		});
	});

	describe("manipulated urls", () => {
		it("creates the row with a trailing slash", async () => {
			const { authorization, section } = await setupSection();

			const response = await api()
				.post(`${transactionsPath(YEAR, MONTH)}/`)
				.set("Authorization", authorization)
				.send(validBody(section.id));

			expect(response.status).toBe(201);
			expect(await countOf(Transaction)).toBe(1);
		});

		it("creates the row in the month written with leading zeros", async () => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id),
				"02026",
				"09"
			);

			expect(response.status).toBe(201);
		});

		it.each([
			["the month 00", "00", "INVALID_PERIOD"],
			["the month 9.0", "9.0", "BAD_REQUEST"],
			["a month with a plus sign", "+9", "BAD_REQUEST"],
			["a month in Arabic-Indic digits", "%D9%A9", "BAD_REQUEST"]
		])("answers 400 for %s and stores nothing", async (_, month, code) => {
			const { authorization, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id),
				YEAR,
				month
			);

			expectError(response, 400, code);
			expect(await countOf(Transaction)).toBe(0);
		});

		it("answers 400 for the id of the period in place of the year and stores nothing", async () => {
			const { authorization, periodId, section } = await setupSection();

			const response = await postTransaction(
				authorization,
				validBody(section.id),
				periodId,
				MONTH
			);

			expectError(response, 400, "BAD_REQUEST");
			expect(await countOf(Transaction)).toBe(0);
		});

		it("ignores a sectionId or a periodId in the query string", async () => {
			const { authorization, section } = await setupSection();
			const other = await setupAnotherUserTransaction();

			const response = await api()
				.post(transactionsPath(YEAR, MONTH))
				.query({
					sectionId: other.section.id,
					periodId: other.periodId
				})
				.set("Authorization", authorization)
				.send(validBody(section.id));

			expect(response.status).toBe(201);
			expect((response.body as TransactionBody).sectionId).toBe(
				section.id
			);
		});
	});

	describe("sessions that changed meanwhile", () => {
		it("rejects the token of a user deactivated meanwhile and stores nothing", async () => {
			const { user, authorization, section } = await setupSection();
			await usersRepository().softDelete(user.id);

			const response = await postTransaction(
				authorization,
				validBody(section.id)
			);

			expectError(response, 401, "UNAUTHORIZED");
			expect(await countOf(Transaction)).toBe(0);
		});

		it("creates the row after the admin role is removed meanwhile", async () => {
			const { user, authorization, section } = await setupSection(
				{},
				{ isAdmin: true }
			);
			await usersRepository().update(user.id, { isAdmin: false });

			const response = await postTransaction(
				authorization,
				validBody(section.id)
			);

			expect(response.status).toBe(201);
		});

		it("creates the row with the same token after the password is reset meanwhile", async () => {
			const { user, authorization, section } = await setupSection();
			await resetPasswordOf(user.id);

			const response = await postTransaction(
				authorization,
				validBody(section.id)
			);

			expect(response.status).toBe(201);
		});
	});
});

describe("PATCH /v1/periods/:year/:month/transactions/:id", () => {
	describe("editing", () => {
		it.each([
			["description", "Arriendo de octubre"],
			["amount", 1_000_000],
			["sortOrder", 7],
			["notes", "Pagar el 5"]
		])("edits %s and persists it", async (field, value) => {
			const { authorization, section, transaction } =
				await setupTransaction(storedRowOverrides());

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					[field]: value
				}
			);

			expect(response.status).toBe(200);
			expect(keysOf(response.body)).toEqual(TRANSACTION_RESPONSE_KEYS);
			expect(response.body).toMatchObject({
				id: transaction.id,
				sectionId: section.id,
				...storedRowOverrides(),
				[field]: value
			});
			expect(await transactionById(transaction.id)).toMatchObject({
				...storedRowOverrides(),
				[field]: value
			});
		});

		it("edits every allowed field at once", async () => {
			const { authorization, periodId, transaction } =
				await setupTransaction(storedRowOverrides());
			const target = await createSection(periodId, { code: "destino" });

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					sectionId: target.id,
					description: "Supermercado",
					amount: -45_990,
					shareType: "fixed",
					shareValue: 10_000,
					paid: true,
					notes: "Compra grande",
					sortOrder: 9
				}
			);

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				id: transaction.id,
				sectionId: target.id,
				description: "Supermercado",
				amount: -45_990,
				shareType: "fixed",
				shareValue: 10_000,
				myShare: -10_000,
				paid: true,
				paidAt: expect.any(String) as string,
				sortOrder: 9,
				notes: "Compra grande",
				items: []
			});
			expect(await transactionById(transaction.id)).toMatchObject({
				sectionId: target.id,
				description: "Supermercado",
				amount: -45_990,
				shareType: "fixed",
				shareValue: 10_000,
				paid: true,
				notes: "Compra grande",
				sortOrder: 9
			});
		});

		it("answers 200 with the row unchanged for an empty body", async () => {
			const { authorization, transaction } =
				await setupTransaction(storedRowOverrides());

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{}
			);

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				id: transaction.id,
				...storedRowOverrides()
			});
			expect(await transactionById(transaction.id)).toMatchObject(
				storedRowOverrides()
			);
		});

		it("answers 200 with the row unchanged when the request has no body", async () => {
			const { authorization, transaction } =
				await setupTransaction(storedRowOverrides());

			const response = await api()
				.patch(transactionPath(YEAR, MONTH, transaction.id))
				.set("Authorization", authorization);

			expect(response.status).toBe(200);
			expect((response.body as TransactionBody).description).toBe(
				"Arriendo"
			);
		});

		it("returns the items of the row in the response", async () => {
			const { authorization, transaction } = await setupTransaction({
				amount: 1500
			});
			await createTransactionItem(transaction.id, { amount: 1000 });
			await createTransactionItem(transaction.id, { amount: 500 });

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					description: "Con ítems"
				}
			);

			const body = response.body as TransactionBody;
			expect(body.items).toHaveLength(2);
			expect(keysOf(body.items[0])).toEqual(ITEM_RESPONSE_KEYS);
			expect(body.amount).toBe(1500);
		});

		it("clears the notes with null", async () => {
			const { authorization, transaction } = await setupTransaction({
				notes: "Algo"
			});

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					notes: null
				}
			);

			expect(response.status).toBe(200);
			expect((response.body as TransactionBody).notes).toBeNull();
			expect((await transactionById(transaction.id))?.notes).toBeNull();
		});

		it("trims the description and the notes", async () => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					description: "  Luz  ",
					notes: "\tnota\n"
				}
			);

			expect(response.body).toMatchObject({
				description: "Luz",
				notes: "nota"
			});
		});

		it.each([0, -1, MAX_AMOUNT, -MAX_AMOUNT])(
			"accepts the amount %p on a row without items",
			async amount => {
				const { authorization, transaction } = await setupTransaction();

				const response = await patchTransaction(
					authorization,
					transaction.id,
					{ amount }
				);

				expect(response.status).toBe(200);
				expect((await transactionById(transaction.id))?.amount).toBe(
					amount
				);
			}
		);

		it("accepts a description of 200 characters and rejects one of 201", async () => {
			const { authorization, transaction } = await setupTransaction();

			const accepted = await patchTransaction(
				authorization,
				transaction.id,
				{
					description: "a".repeat(MAX_DESCRIPTION_LENGTH)
				}
			);
			const rejected = await patchTransaction(
				authorization,
				transaction.id,
				{
					description: "b".repeat(MAX_DESCRIPTION_LENGTH + 1)
				}
			);

			expect(accepted.status).toBe(200);
			expectValidationError(rejected, ["description"]);
			expect((await transactionById(transaction.id))?.description).toBe(
				"a".repeat(MAX_DESCRIPTION_LENGTH)
			);
		});

		it("accepts notes of 2000 characters and rejects 2001", async () => {
			const { authorization, transaction } = await setupTransaction();

			const accepted = await patchTransaction(
				authorization,
				transaction.id,
				{
					notes: "n".repeat(MAX_NOTES_LENGTH)
				}
			);
			const rejected = await patchTransaction(
				authorization,
				transaction.id,
				{
					notes: "m".repeat(MAX_NOTES_LENGTH + 1)
				}
			);

			expect(accepted.status).toBe(200);
			expectValidationError(rejected, ["notes"]);
		});

		it.each([0, MAX_INT])("accepts the sortOrder %p", async sortOrder => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					sortOrder
				}
			);

			expect(response.status).toBe(200);
			expect((response.body as TransactionBody).sortOrder).toBe(
				sortOrder
			);
		});
	});

	describe("section", () => {
		it("moves the row to another section of the same month", async () => {
			const { authorization, periodId, transaction } =
				await setupTransaction();
			const target = await createSection(periodId, { code: "destino" });

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					sectionId: target.id
				}
			);

			expect(response.status).toBe(200);
			expect((response.body as TransactionBody).sectionId).toBe(
				target.id
			);
			expect((await transactionById(transaction.id))?.sectionId).toBe(
				target.id
			);
		});

		it("moves a row with its items and keeps them", async () => {
			const { authorization, periodId, transaction } =
				await setupTransaction({
					amount: 1500
				});
			await createTransactionItem(transaction.id, { amount: 1000 });
			await createTransactionItem(transaction.id, { amount: 500 });
			const target = await createSection(periodId, { code: "destino" });

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					sectionId: target.id
				}
			);

			expect((response.body as TransactionBody).items).toHaveLength(2);
			expect(await itemsOf(transaction.id)).toHaveLength(2);
		});

		it("takes the share of the new section when the row has none of its own", async () => {
			const { authorization, periodId, transaction } =
				await setupTransaction(
					{ amount: 1000 },
					{ shareType: "percent", shareValue: 100 }
				);
			const target = await createSection(periodId, {
				code: "destino",
				shareType: "percent",
				shareValue: 20
			});

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					sectionId: target.id
				}
			);

			expect((response.body as TransactionBody).myShare).toBe(200);
		});

		it("keeps the row in the same section when the same sectionId is sent", async () => {
			const { authorization, section, transaction } =
				await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					sectionId: section.id
				}
			);

			expect(response.status).toBe(200);
			expect((response.body as TransactionBody).sectionId).toBe(
				section.id
			);
		});

		it("answers 404 SECTION_NOT_FOUND for a section of another month and keeps the row", async () => {
			const { user, authorization, section, transaction } =
				await setupTransaction();
			const otherPeriod = await createPeriod(user.id, YEAR, MONTH + 1);
			const otherMonthSection = await createSection(otherPeriod.id);

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					sectionId: otherMonthSection.id,
					description: "Cambio"
				}
			);

			expectError(response, 404, "SECTION_NOT_FOUND");
			expect(await transactionById(transaction.id)).toMatchObject({
				sectionId: section.id,
				description: "Arriendo"
			});
		});

		it("answers 404 SECTION_NOT_FOUND for the section of another user and keeps the row", async () => {
			const { authorization, section, transaction } =
				await setupTransaction();
			const other = await setupAnotherUserTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					sectionId: other.section.id
				}
			);

			expectError(response, 404, "SECTION_NOT_FOUND");
			expect((await transactionById(transaction.id))?.sectionId).toBe(
				section.id
			);
		});

		it("answers 404 SECTION_NOT_FOUND for an unknown section", async () => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					sectionId: UNKNOWN_ID
				}
			);

			expectError(response, 404, "SECTION_NOT_FOUND");
		});
	});

	describe("share", () => {
		it("sets a share on a row that had none", async () => {
			const { authorization, transaction } = await setupTransaction({
				amount: 1000
			});

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					shareType: "percent",
					shareValue: 30
				}
			);

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				shareType: "percent",
				shareValue: 30,
				myShare: 300
			});
			expect(await transactionById(transaction.id)).toMatchObject({
				shareType: "percent",
				shareValue: 30
			});
		});

		it("clears the share with both fields null and goes back to the section share", async () => {
			const { authorization, transaction } = await setupTransaction(
				{ amount: 1000, shareType: "fixed", shareValue: 100 },
				{ shareType: "percent", shareValue: 50 }
			);

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					shareType: null,
					shareValue: null
				}
			);

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				shareType: null,
				shareValue: null,
				myShare: 500
			});
			expect(await transactionById(transaction.id)).toMatchObject({
				shareType: null,
				shareValue: null
			});
		});

		it("keeps the type and changes only the value", async () => {
			const { authorization, transaction } = await setupTransaction({
				amount: 1000,
				shareType: "percent",
				shareValue: 50
			});

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					shareValue: 80
				}
			);

			expect(response.body).toMatchObject({
				shareType: "percent",
				shareValue: 80,
				myShare: 800
			});
		});

		it("keeps the value and changes only the type when it still fits", async () => {
			const { authorization, transaction } = await setupTransaction({
				amount: 1000,
				shareType: "fixed",
				shareValue: 50
			});

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					shareType: "percent"
				}
			);

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				shareType: "percent",
				shareValue: 50,
				myShare: 500
			});
		});

		it("accepts null for both fields on a row that has no share", async () => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					shareType: null,
					shareValue: null
				}
			);

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				shareType: null,
				shareValue: null
			});
		});

		it("accepts a type null alone on a row that has no share", async () => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					shareType: null
				}
			);

			expect(response.status).toBe(200);
		});

		it.each(INVALID_SHARE_PATCHES)(
			"answers 422 INVALID_SHARE for %s and changes nothing",
			async (_label, stored, patch) => {
				const { authorization, transaction } = await setupTransaction({
					...stored,
					description: "Original"
				});

				const response = await patchTransaction(
					authorization,
					transaction.id,
					{
						...patch,
						description: "Cambio"
					}
				);

				expectError(response, 422, "INVALID_SHARE");
				const after = await transactionById(transaction.id);
				expect(after).toMatchObject({
					description: "Original",
					shareType: stored.shareType ?? null,
					shareValue: stored.shareValue ?? null
				});
			}
		);

		it.each([
			["percent", 0],
			["percent", 100],
			["fixed", 0],
			["fixed", MAX_AMOUNT]
		])("accepts the %s share %p", async (shareType, shareValue) => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					shareType,
					shareValue
				}
			);

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({ shareType, shareValue });
		});
	});

	describe("paid", () => {
		it("sets paidAt to the current time when the row becomes paid", async () => {
			const { authorization, transaction } = await setupTransaction();
			const before = Date.now();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					paid: true
				}
			);

			const after = Date.now();
			const { paid, paidAt } = response.body as TransactionBody;
			expect(response.status).toBe(200);
			expect(paid).toBe(true);
			expect(Date.parse(paidAt ?? "")).toBeGreaterThanOrEqual(
				before - CLOCK_TOLERANCE_MS
			);
			expect(Date.parse(paidAt ?? "")).toBeLessThanOrEqual(
				after + CLOCK_TOLERANCE_MS
			);
			const stored = await transactionById(transaction.id);
			expect(stored?.paid).toBe(true);
			expect(stored?.paidAt?.toISOString()).toBe(paidAt);
		});

		it("clears paidAt when the row stops being paid", async () => {
			const { authorization, transaction } = await setupTransaction({
				paid: true,
				paidAt: new Date("2026-09-05T22:10:00.000Z")
			});

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					paid: false
				}
			);

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({ paid: false, paidAt: null });
			expect(await transactionById(transaction.id)).toMatchObject({
				paid: false,
				paidAt: null
			});
		});

		it("keeps paidAt when paid true is sent again", async () => {
			const { authorization, transaction } = await setupTransaction({
				paid: true,
				paidAt: new Date("2026-09-05T22:10:00.000Z")
			});

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					paid: true
				}
			);

			expect(response.status).toBe(200);
			expect((response.body as TransactionBody).paidAt).toBe(
				"2026-09-05T22:10:00.000Z"
			);
			expect(
				(await transactionById(transaction.id))?.paidAt?.toISOString()
			).toBe("2026-09-05T22:10:00.000Z");
		});

		it("keeps paidAt null when paid false is sent again", async () => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					paid: false
				}
			);

			expect(response.body).toMatchObject({ paid: false, paidAt: null });
		});

		it("keeps paidAt when other fields change and paid is not sent", async () => {
			const { authorization, transaction } = await setupTransaction({
				paid: true,
				paidAt: new Date("2026-09-05T22:10:00.000Z")
			});

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					description: "Otro nombre"
				}
			);

			expect(response.body).toMatchObject({
				paid: true,
				paidAt: "2026-09-05T22:10:00.000Z"
			});
		});

		it("keeps the first paidAt when paid true is sent twice as a double click", async () => {
			const { authorization, transaction } = await setupTransaction();

			const first = await patchTransaction(
				authorization,
				transaction.id,
				{
					paid: true
				}
			);
			const second = await patchTransaction(
				authorization,
				transaction.id,
				{
					paid: true
				}
			);

			expect(first.status).toBe(200);
			expect(second.status).toBe(200);
			expect((second.body as TransactionBody).paidAt).toBe(
				(first.body as TransactionBody).paidAt
			);
			expect((first.body as TransactionBody).paidAt).not.toBeNull();
		});

		it("sets a new paidAt when the row is paid again after being unpaid", async () => {
			const { authorization, transaction } = await setupTransaction({
				paid: true,
				paidAt: new Date("2026-01-05T10:00:00.000Z")
			});
			await patchTransaction(authorization, transaction.id, {
				paid: false
			});

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					paid: true
				}
			);

			const { paidAt } = response.body as TransactionBody;
			expect(paidAt).not.toBeNull();
			expect(paidAt).not.toBe("2026-01-05T10:00:00.000Z");
			expect(Date.parse(paidAt ?? "")).toBeGreaterThan(
				Date.parse("2026-01-05T10:00:00.000Z")
			);
		});

		it("answers 422 for a paidAt in the body and does not change it", async () => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					paidAt: "2020-01-01T00:00:00.000Z"
				}
			);

			expectUnknownFields(response, ["paidAt"]);
			expect((await transactionById(transaction.id))?.paidAt).toBeNull();
		});
	});

	describe("a row with items", () => {
		async function setupRowWithItems() {
			const context = await setupTransaction({
				amount: 1500,
				description: "Original"
			});
			await createTransactionItem(context.transaction.id, {
				amount: 1000
			});
			await createTransactionItem(context.transaction.id, {
				amount: 500
			});

			return context;
		}

		it("answers 409 TRANSACTION_AMOUNT_FROM_ITEMS for a different amount and changes nothing", async () => {
			const { authorization, transaction } = await setupRowWithItems();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					amount: 1600,
					description: "Cambio"
				}
			);

			expectError(response, 409, "TRANSACTION_AMOUNT_FROM_ITEMS");
			expect(await transactionById(transaction.id)).toMatchObject({
				amount: 1500,
				description: "Original"
			});
			expect(await itemsOf(transaction.id)).toHaveLength(2);
		});

		it("answers 409 with the Spanish message of the error", async () => {
			const { authorization, transaction } = await setupRowWithItems();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					amount: 0
				}
			);

			expect(response.body).toEqual({
				statusCode: 409,
				code: "TRANSACTION_AMOUNT_FROM_ITEMS",
				message:
					"El monto de un movimiento con ítems es la suma de sus ítems"
			});
		});

		it.each([0, -1500, MAX_AMOUNT])(
			"answers 409 for the amount %p",
			async amount => {
				const { authorization, transaction } =
					await setupRowWithItems();

				const response = await patchTransaction(
					authorization,
					transaction.id,
					{ amount }
				);

				expectError(response, 409, "TRANSACTION_AMOUNT_FROM_ITEMS");
			}
		);

		it("answers 200 and does nothing to the amount when the same amount is sent", async () => {
			const { authorization, transaction } = await setupRowWithItems();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					amount: 1500
				}
			);

			expect(response.status).toBe(200);
			expect((response.body as TransactionBody).amount).toBe(1500);
			expect(await itemsOf(transaction.id)).toHaveLength(2);
		});

		it("applies the other fields when the same amount is sent along with them", async () => {
			const { authorization, transaction } = await setupRowWithItems();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					amount: 1500,
					description: "Nuevo nombre",
					notes: "Con ítems"
				}
			);

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				description: "Nuevo nombre",
				notes: "Con ítems",
				amount: 1500
			});
		});

		it("edits the other fields of a row with items without touching them", async () => {
			const { authorization, transaction } = await setupRowWithItems();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					description: "Solo nombre",
					paid: true,
					sortOrder: 3
				}
			);

			expect(response.status).toBe(200);
			expect((response.body as TransactionBody).items).toHaveLength(2);
			expect(await itemsOf(transaction.id)).toHaveLength(2);
		});

		it("stores the share of the row but keeps adding up the share of the items", async () => {
			const { authorization, transaction } = await setupRowWithItems();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					shareType: "fixed",
					shareValue: 1
				}
			);

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				shareType: "fixed",
				shareValue: 1,
				myShare: 1500
			});
		});

		it("answers 422 and not 409 for a wrong amount shape", async () => {
			const { authorization, transaction } = await setupRowWithItems();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					amount: 9.5
				}
			);

			expectValidationError(response, ["amount"]);
		});
	});

	describe("invalid bodies", () => {
		const cases = Object.entries(CONTRACT_INVALID_VALUES).flatMap(
			([field, values]) =>
				values.map(value => [field, value] as [string, unknown])
		);

		it.each(cases)("answers 422 for %s = %j", async (field, value) => {
			const { authorization, transaction } =
				await setupTransaction(storedRowOverrides());

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					[field]: value
				}
			);

			expectValidationError(response, [field]);
			expect(await transactionById(transaction.id)).toMatchObject(
				storedRowOverrides()
			);
		});

		it.each(FORBIDDEN_FIELDS)(
			"answers 422 for the extra field %s and changes nothing",
			async (field, value) => {
				const { authorization, transaction } =
					await setupTransaction(storedRowOverrides());

				const response = await patchTransaction(
					authorization,
					transaction.id,
					{
						description: "Cambio",
						[field]: value
					}
				);

				expectUnknownFields(response, [field]);
				expect(
					(await transactionById(transaction.id))?.description
				).toBe("Arriendo");
			}
		);

		it("answers 400 for a body that is not valid JSON", async () => {
			const { authorization, transaction } = await setupTransaction();

			const response = await api()
				.patch(transactionPath(YEAR, MONTH, transaction.id))
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("{description:");

			expectError(response, 400, "BAD_REQUEST");
		});

		it("answers 415 for a plain text body and changes nothing", async () => {
			const { authorization, transaction } = await setupTransaction();

			const response = await api()
				.patch(transactionPath(YEAR, MONTH, transaction.id))
				.set("Authorization", authorization)
				.set("Content-Type", "text/plain")
				.send("description=Cambio");

			expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
			expect((await transactionById(transaction.id))?.description).toBe(
				"Arriendo"
			);
		});
	});

	describe("lookup", () => {
		it("answers 404 for a row of another month of the user and keeps it", async () => {
			const { user, authorization } = await setupMonth();
			const otherPeriod = await createPeriod(user.id, YEAR, MONTH + 1);
			const row = await createTransaction(
				(await createSection(otherPeriod.id)).id
			);

			const response = await patchTransaction(authorization, row.id, {
				description: "Cambio"
			});

			expectError(response, 404, "TRANSACTION_NOT_FOUND");
			expect((await transactionById(row.id))?.description).toBe(
				"Arriendo"
			);
		});

		it("answers 404 for a row of another user in the same month and keeps it", async () => {
			const { authorization } = await setupMonth();
			const other = await setupAnotherUserTransaction();

			const response = await patchTransaction(
				authorization,
				other.transaction.id,
				{ description: "Cambio" }
			);

			expectError(response, 404, "TRANSACTION_NOT_FOUND");
			expect(
				(await transactionById(other.transaction.id))?.description
			).toBe("Arriendo");
		});

		it("answers 404 PERIOD_NOT_FOUND when the month belongs to another user only", async () => {
			const { authorization } = await createUserWithSession();
			const other = await setupAnotherUserTransaction();

			const response = await patchTransaction(
				authorization,
				other.transaction.id,
				{ description: "Cambio" }
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
		});

		it("answers 404 to an admin for the row of another user and keeps it", async () => {
			const { authorization, periodId } = await setupMonth({
				isAdmin: true
			});
			await createSection(periodId);
			const other = await setupAnotherUserTransaction();

			const response = await patchTransaction(
				authorization,
				other.transaction.id,
				{ description: "Cambio" }
			);

			expectError(response, 404, "TRANSACTION_NOT_FOUND");
			expect(
				(await transactionById(other.transaction.id))?.description
			).toBe("Arriendo");
		});

		it("answers 404 for an unknown UUID", async () => {
			const { authorization } = await setupSection();

			const response = await patchTransaction(authorization, UNKNOWN_ID, {
				description: "Cambio"
			});

			expectError(response, 404, "TRANSACTION_NOT_FOUND");
		});

		it("answers 404 when the month does not exist", async () => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{ description: "Cambio" },
				YEAR,
				MONTH + 1
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
		});

		it.each(NOT_UUIDS)("answers 400 for the id %p", async id => {
			const { authorization } = await setupSection();

			const response = await patchTransaction(authorization, id, {
				description: "Cambio"
			});

			expectError(response, 400, "BAD_REQUEST");
		});

		it.each(INVALID_MONTHS)("answers 400 for the month %p", async month => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{ description: "Cambio" },
				YEAR,
				month
			);

			expectError(response, 400);
		});

		it.each(INVALID_YEARS)("answers 400 for the year %p", async year => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{ description: "Cambio" },
				year,
				MONTH
			);

			expectError(response, 400);
		});
	});
});

describe("PATCH /v1/periods/:year/:month/transactions/:id with unexpected input", () => {
	describe("text as people write it", () => {
		it("stores SQL and HTML text literally", async () => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					description: "<script>alert(1)</script>",
					notes: "Robert'); DROP TABLE transactions;--"
				}
			);

			expect(response.body).toMatchObject({
				description: "<script>alert(1)</script>",
				notes: "Robert'); DROP TABLE transactions;--"
			});
			expect(await countOf(Transaction)).toBe(1);
		});

		it("stores a description with ñ, emojis, other alphabets and a line break as it is", async () => {
			const { authorization, transaction } = await setupTransaction();
			const description = "Ñandú 🏠 Привет\n日本語";

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					description
				}
			);

			expect((response.body as TransactionBody).description).toBe(
				description
			);
			expect((await transactionById(transaction.id))?.description).toBe(
				description
			);
		});

		it("answers 422 for a description that is only spaces, symbols or emojis", async () => {
			const { authorization, transaction } = await setupTransaction();

			for (const description of ["   ", "!!!", "🏠🏠", "\n"]) {
				const response = await patchTransaction(
					authorization,
					transaction.id,
					{
						description
					}
				);

				expectValidationError(response, ["description"]);
			}
			expect((await transactionById(transaction.id))?.description).toBe(
				"Arriendo"
			);
		});

		it("answers 422 for a text with the null character", async () => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					notes: "ab\u0000cd"
				}
			);

			expectValidationError(response, ["notes"]);
		});
	});

	describe("repeated and parallel requests", () => {
		it("accepts the same patch twice", async () => {
			const { authorization, transaction } = await setupTransaction();

			const first = await patchTransaction(
				authorization,
				transaction.id,
				{
					description: "Nuevo"
				}
			);
			const second = await patchTransaction(
				authorization,
				transaction.id,
				{
					description: "Nuevo"
				}
			);

			expect(first.status).toBe(200);
			expect(second.status).toBe(200);
			expect(second.body).toEqual(first.body);
		});

		it("accepts parallel patches of different fields without failing", async () => {
			const { authorization, transaction } = await setupTransaction({
				description: "Original",
				sortOrder: 0
			});

			const responses = await Promise.all([
				patchTransaction(authorization, transaction.id, {
					sortOrder: 5
				}),
				patchTransaction(authorization, transaction.id, {
					description: "Paralelo"
				})
			]);

			expect(responses.map(({ status }) => status)).toEqual([200, 200]);
			const stored = await transactionById(transaction.id);
			expect([0, 5]).toContain(stored?.sortOrder);
			expect(["Original", "Paralelo"]).toContain(stored?.description);
			expect(
				stored?.sortOrder === 5 || stored?.description === "Paralelo"
			).toBe(true);
		});

		it("keeps one of two parallel renames, whichever arrives last", async () => {
			const { authorization, transaction } = await setupTransaction();

			const responses = await Promise.all([
				patchTransaction(authorization, transaction.id, {
					description: "Primera"
				}),
				patchTransaction(authorization, transaction.id, {
					description: "Segunda"
				})
			]);

			expect(responses.map(({ status }) => status)).toEqual([200, 200]);
			expect(["Primera", "Segunda"]).toContain(
				(await transactionById(transaction.id))?.description
			);
		});

		it("never leaves paidAt out of step with paid when paying and unpaying at once", async () => {
			const { authorization, transaction } = await setupTransaction();

			const responses = await Promise.all([
				patchTransaction(authorization, transaction.id, { paid: true }),
				patchTransaction(authorization, transaction.id, {
					paid: false
				}),
				patchTransaction(authorization, transaction.id, { paid: true })
			]);

			expect(responses.map(({ status }) => status)).toEqual([
				200, 200, 200
			]);
			const stored = await transactionById(transaction.id);
			expect(stored?.paidAt !== null).toBe(stored?.paid);
		});

		it("never answers 500 when the row is deleted while it is being edited", async () => {
			const { authorization, transaction } = await setupTransaction();

			const [edited, deleted] = await Promise.all([
				patchTransaction(authorization, transaction.id, {
					description: "Carrera"
				}),
				deleteTransaction(authorization, transaction.id)
			]);

			expect([200, 404]).toContain(edited.status);
			expect(deleted.status).toBe(204);
			expect(await transactionById(transaction.id)).toBeNull();
		});

		it("never answers 500 when the section is deleted while the row is being moved into it", async () => {
			const { authorization, periodId, transaction } =
				await setupTransaction();
			const target = await createSection(periodId, { code: "destino" });

			const [moved, deleted] = await Promise.all([
				patchTransaction(authorization, transaction.id, {
					sectionId: target.id
				}),
				api()
					.delete(
						`/v1/periods/${YEAR}/${MONTH}/sections/${target.id}`
					)
					.set("Authorization", authorization)
			]);

			expect([200, 404]).toContain(moved.status);
			expect([204, 409]).toContain(deleted.status);
			expect(await transactionById(transaction.id)).not.toBeNull();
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
				const { authorization, transaction } =
					await setupTransaction(storedRowOverrides());

				const response = await patchTransaction(
					authorization,
					transaction.id,
					{
						[field]: value
					}
				);

				expectValidationError(response, [field]);
				expect(await transactionById(transaction.id)).toMatchObject(
					storedRowOverrides()
				);
			}
		);

		it.each(["shareType", "shareValue", "notes"])(
			"accepts %s null",
			async field => {
				const { authorization, transaction } = await setupTransaction({
					notes: "Algo"
				});

				const response = await patchTransaction(
					authorization,
					transaction.id,
					{
						[field]: null
					}
				);

				expect(response.status).toBe(200);
			}
		);

		it("answers 400 for a JSON null body", async () => {
			const { authorization, transaction } = await setupTransaction();

			const response = await api()
				.patch(transactionPath(YEAR, MONTH, transaction.id))
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("null");

			expectError(response, 400, "BAD_REQUEST");
		});

		it("answers 422 for a JSON array and changes nothing", async () => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				[{ description: "Lista" }]
			);

			expectError(response, 422, "VALIDATION_FAILED");
			expect((await transactionById(transaction.id))?.description).toBe(
				"Arriendo"
			);
		});

		it("answers 413 for a body over the size limit and changes nothing", async () => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					notes: "n".repeat(200_000)
				}
			);

			expectError(response, 413, "PAYLOAD_TOO_LARGE");
			expect((await transactionById(transaction.id))?.notes).toBeNull();
		});
	});

	describe("manipulated urls and rows deleted meanwhile", () => {
		it("answers 404 when editing a row that was just deleted", async () => {
			const { authorization, transaction } = await setupTransaction();
			await deleteTransaction(authorization, transaction.id);

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					description: "Zombi"
				}
			);

			expectError(response, 404, "TRANSACTION_NOT_FOUND");
			expect(await countOf(Transaction)).toBe(0);
		});

		it("answers 404 for a row of a month another tab just deleted", async () => {
			const { authorization, transaction } = await setupTransaction();
			await deletePeriod(authorization);

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					description: "Zombi"
				}
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
		});

		it("finds the row by its id in uppercase", async () => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id.toUpperCase(),
				{ description: "Mayúsculas" }
			);

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				id: transaction.id,
				description: "Mayúsculas"
			});
		});

		it.each(ANOTHER_RESOURCE_KINDS)(
			"answers 404 for the id of a %s and changes nothing",
			async kind => {
				const { user, authorization, periodId, section, transaction } =
					await setupTransaction();
				const item = await createTransactionItem(transaction.id);
				const other = await setupAnotherUserTransaction();
				const ids = {
					period: periodId,
					user: user.id,
					section: section.id,
					item: item.id,
					"another user transaction": other.transaction.id
				};

				const response = await patchTransaction(
					authorization,
					ids[kind],
					{
						description: "Cambio"
					}
				);

				expectError(response, 404, "TRANSACTION_NOT_FOUND");
				expect(
					(await transactionById(transaction.id))?.description
				).toBe("Arriendo");
			}
		);

		it.each(MALFORMED_IDS)("answers 400 for the id %p", async id => {
			const { authorization } = await setupSection();

			const response = await patchTransaction(authorization, id, {
				description: "Nada"
			});

			expectError(response, 400, "BAD_REQUEST");
		});

		it("answers 404 for the row of the right month number but another year", async () => {
			const { authorization, transaction } = await setupTransaction();

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{ description: "Cambio" },
				YEAR - 1,
				MONTH
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
		});

		it("ignores a userId or a sectionId in the query string", async () => {
			const { authorization, section, transaction } =
				await setupTransaction();
			const other = await setupAnotherUserTransaction();

			const response = await api()
				.patch(transactionPath(YEAR, MONTH, transaction.id))
				.query({ userId: other.user.id, sectionId: other.section.id })
				.set("Authorization", authorization)
				.send({ description: "Cambio" });

			expect(response.status).toBe(200);
			expect((response.body as TransactionBody).sectionId).toBe(
				section.id
			);
		});
	});

	describe("sessions that changed meanwhile", () => {
		it("rejects the token of a user deactivated meanwhile and changes nothing", async () => {
			const { user, authorization, transaction } =
				await setupTransaction();
			await usersRepository().softDelete(user.id);

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					description: "Cambio"
				}
			);

			expectError(response, 401, "UNAUTHORIZED");
			expect((await transactionById(transaction.id))?.description).toBe(
				"Arriendo"
			);
		});

		it("edits after the admin role is removed meanwhile", async () => {
			const { user, authorization, transaction } = await setupTransaction(
				{},
				{},
				{ isAdmin: true }
			);
			await usersRepository().update(user.id, { isAdmin: false });

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					description: "Cambio"
				}
			);

			expect(response.status).toBe(200);
		});

		it("edits with the same token after the password is reset meanwhile", async () => {
			const { user, authorization, transaction } =
				await setupTransaction();
			await resetPasswordOf(user.id);

			const response = await patchTransaction(
				authorization,
				transaction.id,
				{
					description: "Cambio"
				}
			);

			expect(response.status).toBe(200);
		});
	});
});

describe("DELETE /v1/periods/:year/:month/transactions/:id", () => {
	it("answers 204 with no body and removes the row", async () => {
		const { authorization, transaction } = await setupTransaction();

		const response = await deleteTransaction(authorization, transaction.id);

		expect(response.status).toBe(204);
		expect(response.body).toEqual({});
		expect(response.text).toBe("");
		expect(await transactionById(transaction.id)).toBeNull();
	});

	it("keeps the other rows of the section and of the month", async () => {
		const { authorization, periodId, section, transaction } =
			await setupTransaction();
		const sibling = await createTransaction(section.id, {
			description: "Luz"
		});
		const otherSection = await createSection(periodId);
		const cousin = await createTransaction(otherSection.id);

		await deleteTransaction(authorization, transaction.id);

		expect(idsOf(await getTransactions(authorization)).sort()).toEqual(
			[sibling.id, cousin.id].sort()
		);
	});

	it("removes the items of the row and keeps the items of the other rows", async () => {
		const { authorization, section, transaction } =
			await setupTransaction();
		const sibling = await createTransaction(section.id);
		await createTransactionItem(transaction.id);
		await createTransactionItem(transaction.id);
		const kept = await createTransactionItem(sibling.id);

		const response = await deleteTransaction(authorization, transaction.id);

		expect(response.status).toBe(204);
		expect(await itemsOf(transaction.id)).toHaveLength(0);
		expect((await itemsOf(sibling.id)).map(({ id }) => id)).toEqual([
			kept.id
		]);
		expect(await countOf(TransactionItem)).toBe(1);
	});

	it("keeps the section, which can be deleted afterwards", async () => {
		const { authorization, section, transaction } =
			await setupTransaction();

		await deleteTransaction(authorization, transaction.id);

		await api()
			.delete(`/v1/periods/${YEAR}/${MONTH}/sections/${section.id}`)
			.set("Authorization", authorization)
			.expect(204);
	});

	it("answers 404 for a row of another user and keeps it", async () => {
		const { authorization } = await setupMonth();
		const other = await setupAnotherUserTransaction();

		const response = await deleteTransaction(
			authorization,
			other.transaction.id
		);

		expectError(response, 404, "TRANSACTION_NOT_FOUND");
		expect(await transactionById(other.transaction.id)).not.toBeNull();
	});

	it("answers 404 PERIOD_NOT_FOUND when the month belongs to another user only and keeps the row", async () => {
		const { authorization } = await createUserWithSession();
		const other = await setupAnotherUserTransaction();

		const response = await deleteTransaction(
			authorization,
			other.transaction.id
		);

		expectError(response, 404, "PERIOD_NOT_FOUND");
		expect(await transactionById(other.transaction.id)).not.toBeNull();
	});

	it("answers 404 to an admin for the row of another user and keeps it", async () => {
		const { authorization, periodId } = await setupMonth({ isAdmin: true });
		await createSection(periodId);
		const other = await setupAnotherUserTransaction();

		const response = await deleteTransaction(
			authorization,
			other.transaction.id
		);

		expectError(response, 404, "TRANSACTION_NOT_FOUND");
		expect(await transactionById(other.transaction.id)).not.toBeNull();
	});

	it("answers 404 for a row of another month of the user and keeps it", async () => {
		const { user, authorization } = await setupMonth();
		const otherPeriod = await createPeriod(user.id, YEAR, MONTH + 1);
		const row = await createTransaction(
			(await createSection(otherPeriod.id)).id
		);

		const response = await deleteTransaction(authorization, row.id);

		expectError(response, 404, "TRANSACTION_NOT_FOUND");
		expect(await transactionById(row.id)).not.toBeNull();
	});

	it("answers 404 for an unknown UUID", async () => {
		const { authorization } = await setupSection();

		expectError(
			await deleteTransaction(authorization, UNKNOWN_ID),
			404,
			"TRANSACTION_NOT_FOUND"
		);
	});

	it("answers 404 when the month does not exist", async () => {
		const { authorization, transaction } = await setupTransaction();

		const response = await deleteTransaction(
			authorization,
			transaction.id,
			YEAR,
			MONTH + 1
		);

		expectError(response, 404, "PERIOD_NOT_FOUND");
		expect(await transactionById(transaction.id)).not.toBeNull();
	});

	it.each(NOT_UUIDS)("answers 400 for the id %p", async id => {
		const { authorization } = await setupTransaction();

		expectError(
			await deleteTransaction(authorization, id),
			400,
			"BAD_REQUEST"
		);
		expect(await countOf(Transaction)).toBe(1);
	});

	it.each(INVALID_MONTHS)("answers 400 for the month %p", async month => {
		const { authorization, transaction } = await setupTransaction();

		const response = await deleteTransaction(
			authorization,
			transaction.id,
			YEAR,
			month
		);

		expectError(response, 400);
		expect(await transactionById(transaction.id)).not.toBeNull();
	});

	it.each(INVALID_YEARS)("answers 400 for the year %p", async year => {
		const { authorization, transaction } = await setupTransaction();

		const response = await deleteTransaction(
			authorization,
			transaction.id,
			year,
			MONTH
		);

		expectError(response, 400);
		expect(await transactionById(transaction.id)).not.toBeNull();
	});
});

describe("DELETE /v1/periods/:year/:month/transactions/:id with unexpected input", () => {
	it("answers 404 when it is deleted twice", async () => {
		const { authorization, transaction } = await setupTransaction();

		const first = await deleteTransaction(authorization, transaction.id);
		const second = await deleteTransaction(authorization, transaction.id);

		expect(first.status).toBe(204);
		expectError(second, 404, "TRANSACTION_NOT_FOUND");
	});

	it("answers 204 and 404 for two parallel deletes, never 500", async () => {
		const { authorization, transaction } = await setupTransaction();
		await createTransactionItem(transaction.id);

		const responses = await Promise.all([
			deleteTransaction(authorization, transaction.id),
			deleteTransaction(authorization, transaction.id)
		]);

		expect(responses.map(({ status }) => status).sort()).toEqual([
			204, 404
		]);
		expect(await transactionById(transaction.id)).toBeNull();
		expect(await countOf(TransactionItem)).toBe(0);
	});

	it("deletes the row by its id in uppercase", async () => {
		const { authorization, transaction } = await setupTransaction();

		const response = await deleteTransaction(
			authorization,
			transaction.id.toUpperCase()
		);

		expect(response.status).toBe(204);
		expect(await transactionById(transaction.id)).toBeNull();
	});

	it.each(ANOTHER_RESOURCE_KINDS)(
		"answers 404 for the id of a %s and deletes nothing",
		async kind => {
			const { user, authorization, periodId, section, transaction } =
				await setupTransaction();
			const item = await createTransactionItem(transaction.id);
			const other = await setupAnotherUserTransaction();
			const ids = {
				period: periodId,
				user: user.id,
				section: section.id,
				item: item.id,
				"another user transaction": other.transaction.id
			};

			const response = await deleteTransaction(authorization, ids[kind]);

			expectError(response, 404, "TRANSACTION_NOT_FOUND");
			expect(await transactionById(transaction.id)).not.toBeNull();
			expect(await itemsOf(transaction.id)).toHaveLength(1);
			expect(await transactionById(other.transaction.id)).not.toBeNull();
		}
	);

	it.each(MALFORMED_IDS)("answers 400 for the id %p", async id => {
		const { authorization } = await setupTransaction();

		expectError(
			await deleteTransaction(authorization, id),
			400,
			"BAD_REQUEST"
		);
		expect(await countOf(Transaction)).toBe(1);
	});

	it("answers 404 for a row of a month another tab just deleted", async () => {
		const { authorization, transaction } = await setupTransaction();
		await deletePeriod(authorization);

		const response = await deleteTransaction(authorization, transaction.id);

		expectError(response, 404, "PERIOD_NOT_FOUND");
	});

	it("ignores a JSON body sent with the request", async () => {
		const { authorization, transaction } = await setupTransaction();

		const response = await api()
			.delete(transactionPath(YEAR, MONTH, transaction.id))
			.set("Authorization", authorization)
			.send({ force: true });

		expect(response.status).toBe(204);
		expect(await transactionById(transaction.id)).toBeNull();
	});

	it("answers 415 for a plain text body and keeps the row", async () => {
		const { authorization, transaction } = await setupTransaction();

		const response = await api()
			.delete(transactionPath(YEAR, MONTH, transaction.id))
			.set("Authorization", authorization)
			.set("Content-Type", "text/plain")
			.send("borrar");

		expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
		expect(await transactionById(transaction.id)).not.toBeNull();
	});

	it("ignores a userId in the query string and does not delete the row of another user", async () => {
		const { authorization, transaction } = await setupTransaction();
		const other = await setupAnotherUserTransaction();

		const response = await api()
			.delete(transactionPath(YEAR, MONTH, other.transaction.id))
			.query({ userId: other.user.id })
			.set("Authorization", authorization);

		expectError(response, 404, "TRANSACTION_NOT_FOUND");
		expect(await transactionById(other.transaction.id)).not.toBeNull();
		expect(await transactionById(transaction.id)).not.toBeNull();
	});

	it("rejects the token of a user deactivated meanwhile and keeps the row", async () => {
		const { user, authorization, transaction } = await setupTransaction();
		await usersRepository().softDelete(user.id);

		const response = await deleteTransaction(authorization, transaction.id);

		expectError(response, 401, "UNAUTHORIZED");
		expect(await transactionById(transaction.id)).not.toBeNull();
	});

	it("deletes after the admin role is removed meanwhile", async () => {
		const { user, authorization, transaction } = await setupTransaction(
			{},
			{},
			{ isAdmin: true }
		);
		await usersRepository().update(user.id, { isAdmin: false });

		const response = await deleteTransaction(authorization, transaction.id);

		expect(response.status).toBe(204);
	});

	it("deletes with the same token after the password is reset meanwhile", async () => {
		const { user, authorization, transaction } = await setupTransaction();
		await resetPasswordOf(user.id);

		const response = await deleteTransaction(authorization, transaction.id);

		expect(response.status).toBe(204);
	});

	it("deletes the row and its items when an item is being added at the same time, never answering 500", async () => {
		const { authorization, transaction } = await setupTransaction();
		await createTransactionItem(transaction.id, { amount: 100 });

		const [deleted, added] = await Promise.all([
			deleteTransaction(authorization, transaction.id),
			postItem(authorization, transaction.id, {
				description: "Carrera",
				amount: 5,
				date: "2026-09-03"
			})
		]);

		expect(deleted.status).toBe(204);
		expect([201, 404]).toContain(added.status);
		expect(await transactionById(transaction.id)).toBeNull();
		expect(await countOf(TransactionItem)).toBe(0);
	});
});

function storedRowOverrides() {
	return {
		description: "Arriendo",
		amount: 950_000,
		shareType: "percent" as const,
		shareValue: 40,
		sortOrder: 3,
		notes: "Original"
	};
}

async function setupMonth(
	overrides: Partial<User> = {}
): Promise<{ user: User; authorization: string; periodId: string }> {
	const { user, authorization } = await createUserWithSession(overrides);
	const period = await createPeriod(user.id, YEAR, MONTH);

	return { user, authorization, periodId: period.id };
}

async function setupSection(
	sectionOverrides: DeepPartial<Section> = {},
	userOverrides: Partial<User> = {}
) {
	const context = await setupMonth(userOverrides);
	const section = await createSection(
		context.periodId,
		Object.assign(
			{
				code: "egresos-hogar",
				name: "Egresos Hogar",
				type: "expense" as const,
				shareType: "percent" as const,
				shareValue: 100
			},
			sectionOverrides
		)
	);

	return { ...context, section };
}

async function setupTransaction(
	transactionOverrides: DeepPartial<Transaction> = {},
	sectionOverrides: DeepPartial<Section> = {},
	userOverrides: Partial<User> = {}
) {
	const context = await setupSection(sectionOverrides, userOverrides);
	const transaction = await createTransaction(
		context.section.id,
		Object.assign(
			{ description: "Arriendo", amount: 950_000 },
			transactionOverrides
		)
	);

	return { ...context, transaction };
}

async function setupAnotherUserTransaction() {
	return await setupTransaction();
}

async function deleteUser(userId: string): Promise<void> {
	await testApp().get(DataSource).getRepository(User).delete({ id: userId });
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
