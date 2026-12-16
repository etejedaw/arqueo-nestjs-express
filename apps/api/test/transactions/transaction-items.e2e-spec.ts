import type { Response, Test } from "supertest";
import { DataSource, DeepPartial } from "typeorm";

import { Section } from "../../src/sections/entities/section.entity";
import { Transaction } from "../../src/transactions/entities/transaction.entity";
import { TransactionItem } from "../../src/transactions/entities/transaction-item.entity";
import { User } from "../../src/users/entities/user.entity";
import { api, testApp, useTestApp } from "../helpers/app.helper";
import {
	bearer,
	createUserWithSession,
	refreshOverHttp,
	signAccessToken
} from "../helpers/auth.helper";
import {
	ActionWeights,
	createErraticMonth,
	expectMonthInvariants,
	expectStoredInvariants,
	listedRow,
	outcomeOf,
	PASTED_AMOUNTS,
	PASTED_DESCRIPTIONS,
	playInBursts,
	playSequence,
	shareOf,
	storedItemsOfPeriod,
	storedRowsOfPeriod
} from "../helpers/erratic-user.helper";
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
import {
	expireAccessTokens,
	idOf,
	JOURNEY_ADMIN_EMAIL,
	postMonth,
	postSection,
	setActiveOverHttp,
	startJourney
} from "../helpers/journey.helper";

const YEAR = 2026;
const MONTH = 9;
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const MAX_AMOUNT = Number.MAX_SAFE_INTEGER;
const MAX_DESCRIPTION_LENGTH = 200;
const TRANSACTION_RESPONSE_KEYS = [
	"amount",
	"contactId",
	"debtor",
	"description",
	"id",
	"installment",
	"items",
	"myShare",
	"notes",
	"paid",
	"paidAt",
	"sectionId",
	"series",
	"shareType",
	"shareValue",
	"sortOrder",
	"splitContactId"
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
const ACCEPTED_DATES = [
	"2026-09-03",
	"2026-01-01",
	"2026-12-31",
	"2028-02-29",
	"2000-02-29",
	"1900-01-01",
	"9999-12-31",
	"2025-08-15",
	"2030-01-01"
];
const INVALID_DATES = [
	"2026-02-30",
	"2026-02-29",
	"2100-02-29",
	"1900-02-29",
	"2026-13-01",
	"2026-00-10",
	"2026-09-00",
	"2026-09-31",
	"2026-9-3",
	"2026-09-3",
	"26-09-03",
	"20260903",
	"03/09/2026",
	"2026/09/03",
	"2026-09-03T10:00:00Z",
	"2026-09-03T00:00:00",
	"2026-09-03T00:00:00.000Z",
	"2026-09-03 10:00",
	"+002026-09-03",
	"２０２６-09-03",
	"٢٠٢٦-٠٩-٠٣",
	"2026-W36-4",
	"2026-246",
	"2026-09",
	"2026",
	"hoy",
	"",
	"   "
];
const CONTRACT_INVALID_VALUES: Record<string, unknown[]> = {
	description: [9, "", "!!!", "   ", "🏠", "¡¿?!", "---"],
	amount: [9.5, "100", MAX_AMOUNT + 1, -(MAX_AMOUNT + 1), 1e20],
	date: ["2026-02-30", "2026-13-01", "26-09-03", "hoy", ""],
	shareType: ["other", ""],
	shareValue: [9.5, -1]
};
const WRONG_SHAPE_VALUES: Record<string, unknown[]> = {
	description: [
		true,
		null,
		[],
		["Supermercado"],
		{},
		{ a: 1 },
		"   ",
		"\n\t",
		9
	],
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
	date: [
		null,
		true,
		[],
		{},
		20_260_903,
		0,
		1.5,
		["2026-09-03"],
		"2026-09-03T10:00:00Z",
		"2026-09-03 10:00",
		"20260903",
		"03/09/2026"
	],
	shareType: [9, [], {}, true, "PERCENT", " fixed ", "other", ""],
	shareValue: ["9", true, [], {}, "abc", "50%", 1e20, MAX_AMOUNT + 1, 9.5, -1]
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
	["transactionId", UNKNOWN_ID],
	["myShare", 1],
	["createdAt", "2026-09-05T22:10:00.000Z"],
	["updatedAt", "2026-09-05T22:10:00.000Z"],
	["paid", true],
	["notes", "nota"],
	["sortOrder", 1],
	["sectionId", UNKNOWN_ID],
	["items", []],
	["unknown", "x"]
];
const ITEM_SHARE_CASES: [string, number, string, number, number][] = [
	["a percent rounded away from zero", 100_001, "percent", 50, 50_001],
	[
		"a negative percent rounded away from zero",
		-100_001,
		"percent",
		50,
		-50_001
	],
	["a percent that rounds 0.5 to 1", 2, "percent", 25, 1],
	["a percent that rounds -0.5 to -1", -2, "percent", 25, -1],
	["a percent of zero", 1000, "percent", 0, 0],
	["a percent of 100", 1000, "percent", 100, 1000],
	["a fixed share below the amount", 973_750, "fixed", 150_000, 150_000],
	[
		"a fixed share capped at a smaller amount",
		100_000,
		"fixed",
		150_000,
		100_000
	],
	[
		"a fixed share with the sign of a negative amount",
		-973_750,
		"fixed",
		150_000,
		-150_000
	],
	[
		"a fixed share capped at a negative amount",
		-100_000,
		"fixed",
		150_000,
		-100_000
	],
	["a fixed share of zero", 1000, "fixed", 0, 0],
	["a fixed share over an amount of zero", 0, "fixed", 100, 0],
	[
		"an exact percent of a huge amount",
		9_007_199_254_740_990,
		"percent",
		10,
		900_719_925_474_099
	],
	[
		"an exact percent of a huge negative amount",
		-9_007_199_254_740_990,
		"percent",
		70,
		-6_305_039_478_318_693
	],
	[
		"half of the largest safe integer",
		MAX_AMOUNT,
		"percent",
		50,
		4_503_599_627_370_496
	],
	[
		"half of the smallest safe integer",
		-MAX_AMOUNT,
		"percent",
		50,
		-4_503_599_627_370_496
	],
	[
		"the largest safe integer as a fixed share of a small amount",
		-5,
		"fixed",
		MAX_AMOUNT,
		-5
	]
];

interface StoredShare {
	shareType?: "percent" | "fixed";
	shareValue?: number;
}

const INVALID_SHARE_PATCHES: [string, StoredShare, Record<string, unknown>][] =
	[
		["only a type on an item without share", {}, { shareType: "percent" }],
		["only a value on an item without share", {}, { shareValue: 50 }],
		[
			"a value above 100 on a percent item",
			{ shareType: "percent", shareValue: 50 },
			{ shareValue: 150 }
		],
		[
			"a switch to percent on a fixed item with a value above 100",
			{ shareType: "fixed", shareValue: 150_000 },
			{ shareType: "percent" }
		],
		[
			"a type null alone on an item that has a share",
			{ shareType: "percent", shareValue: 50 },
			{ shareType: null }
		],
		[
			"a value null alone on an item that has a share",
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

const ERRATIC_SEEDS = [31_415_926, 27_182_818];
const SEQUENCE_STEPS = 150;
const BURSTS = 50;
const ITEM_WEIGHTS: ActionWeights = {
	createRow: 1.5,
	patchRow: 1.5,
	deleteRow: 0.7,
	createItem: 4,
	patchItem: 3,
	deleteItem: 2.5
};
const PASTED_DATES: [string, string][] = [
	["a Chilean date with dashes", "03-09-2026"],
	["a Chilean date with slashes and no zeros", "3/9/2026"],
	["a Chilean date with dashes and no zeros", "3-9-2026"],
	["a date with a leading space", " 2026-09-03"],
	["a date with a trailing space", "2026-09-03 "],
	["a date with a trailing line break", "2026-09-03\n"],
	["a date with a trailing no-break space", "2026-09-03\u00A0"],
	["a date with spaces around the dashes", "2026 - 09 - 03"]
];
const MONTH_DELETED_MEANWHILE_OUTCOMES = [
	"200",
	"201",
	"204",
	"404 PERIOD_NOT_FOUND",
	"404 TRANSACTION_NOT_FOUND",
	"404 TRANSACTION_ITEM_NOT_FOUND"
];

useTestApp();

function itemsPath(
	year: number | string,
	month: number | string,
	transactionId: string
): string {
	return `/v1/periods/${year}/${month}/transactions/${transactionId}/items`;
}

function itemPath(
	year: number | string,
	month: number | string,
	transactionId: string,
	itemId: string
): string {
	return `${itemsPath(year, month, transactionId)}/${itemId}`;
}

function validItem(overrides: Record<string, unknown> = {}) {
	return {
		description: "Supermercado",
		amount: 45_990,
		date: "2026-09-03",
		...overrides
	};
}

async function postItem(
	authorization: string,
	transactionId: string,
	body: unknown,
	year: number | string = YEAR,
	month: number | string = MONTH
) {
	return await api()
		.post(itemsPath(year, month, transactionId))
		.set("Authorization", authorization)
		.send(body as object);
}

async function patchItem(
	authorization: string,
	transactionId: string,
	itemId: string,
	body: unknown,
	year: number | string = YEAR,
	month: number | string = MONTH
) {
	return await api()
		.patch(itemPath(year, month, transactionId, itemId))
		.set("Authorization", authorization)
		.send(body as object);
}

async function deleteItem(
	authorization: string,
	transactionId: string,
	itemId: string,
	year: number | string = YEAR,
	month: number | string = MONTH
) {
	return await api()
		.delete(itemPath(year, month, transactionId, itemId))
		.set("Authorization", authorization);
}

async function getTransactions(authorization: string) {
	return await api()
		.get(`/v1/periods/${YEAR}/${MONTH}/transactions`)
		.set("Authorization", authorization);
}

function withSession(request: Test, authorization?: string): Test {
	return authorization === undefined
		? request
		: request.set("Authorization", authorization);
}

describe("session on every transaction items endpoint", () => {
	const ENDPOINTS: [string, (authorization?: string) => Test][] = [
		[
			"POST create",
			authorization =>
				withSession(
					api().post(itemsPath(YEAR, MONTH, UNKNOWN_ID)),
					authorization
				).send(validItem())
		],
		[
			"PATCH update",
			authorization =>
				withSession(
					api().patch(itemPath(YEAR, MONTH, UNKNOWN_ID, UNKNOWN_ID)),
					authorization
				).send({})
		],
		[
			"DELETE remove",
			authorization =>
				withSession(
					api().delete(itemPath(YEAR, MONTH, UNKNOWN_ID, UNKNOWN_ID)),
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
			await testApp()
				.get(DataSource)
				.getRepository(User)
				.delete({ id: user.id });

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
			.post(itemsPath(YEAR, MONTH, UNKNOWN_ID))
			.set("Authorization", header)
			.send(validItem());

		expectError(response, 401, "UNAUTHORIZED");
	});
});

describe("roles on the transaction items endpoints", () => {
	it.each([
		["a regular user", false],
		["an admin", true]
	])(
		"lets %s create, edit and delete the items of their own rows",
		async (_label, isAdmin) => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }], {}, {}, { isAdmin });

			const created = await postItem(
				authorization,
				transaction.id,
				validItem()
			);
			const edited = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description: "Editado" }
			);
			const deleted = await deleteItem(
				authorization,
				transaction.id,
				items[0].id
			);

			expect(created.status).toBe(201);
			expect(edited.status).toBe(200);
			expect(deleted.status).toBe(204);
		}
	);

	it.each([
		["a regular user", false],
		["an admin", true]
	])(
		"answers 404 to %s for the items of another user and keeps them",
		async (_label, isAdmin) => {
			const { authorization } = await createUserWithSession({ isAdmin });
			const other = await setupRowWithItems([{ amount: 100 }]);

			const created = await postItem(
				authorization,
				other.transaction.id,
				validItem()
			);
			const edited = await patchItem(
				authorization,
				other.transaction.id,
				other.items[0].id,
				{ description: "Ajeno" }
			);
			const deleted = await deleteItem(
				authorization,
				other.transaction.id,
				other.items[0].id
			);

			expectError(created, 404, "PERIOD_NOT_FOUND");
			expectError(edited, 404, "PERIOD_NOT_FOUND");
			expectError(deleted, 404, "PERIOD_NOT_FOUND");
			expect(await itemsOf(other.transaction.id)).toHaveLength(1);
		}
	);
});

describe("POST /v1/periods/:year/:month/transactions/:id/items", () => {
	describe("creating", () => {
		it("creates an item, answers the whole row and persists the item", async () => {
			const { authorization, section, transaction } = await setupRow({
				amount: 0,
				description: "Compras"
			});

			const response = await postItem(
				authorization,
				transaction.id,
				validItem()
			);

			expect(response.status).toBe(201);
			expect(keysOf(response.body)).toEqual(TRANSACTION_RESPONSE_KEYS);
			expect(response.body).toEqual({
				id: transaction.id,
				sectionId: section.id,
				description: "Compras",
				amount: 45_990,
				shareType: null,
				shareValue: null,
				myShare: 45_990,
				paid: false,
				paidAt: null,
				sortOrder: 0,
				notes: null,
				series: null,
				installment: null,
				contactId: null,
				splitContactId: null,
				debtor: null,
				items: [
					{
						id: expect.any(String) as string,
						description: "Supermercado",
						amount: 45_990,
						shareType: null,
						shareValue: null,
						myShare: 45_990,
						date: "2026-09-03"
					}
				]
			});
			const [stored] = await itemsOf(transaction.id);
			expect(stored).toMatchObject({
				id: (response.body as TransactionBody).items[0].id,
				transactionId: transaction.id,
				description: "Supermercado",
				amount: 45_990,
				shareType: null,
				shareValue: null,
				date: "2026-09-03"
			});
		});

		it("returns each item with exactly the documented fields", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ shareType: "percent", shareValue: 50 })
			);

			const [item] = (response.body as TransactionBody).items;
			expect(keysOf(item)).toEqual(ITEM_RESPONSE_KEYS);
			expect(item).toMatchObject({
				shareType: "percent",
				shareValue: 50,
				myShare: 22_995
			});
		});

		it("keeps the other fields of the row as they were", async () => {
			const { authorization, transaction } = await setupRow({
				description: "Compras",
				shareType: "percent",
				shareValue: 40,
				paid: true,
				paidAt: new Date("2026-09-05T22:10:00.000Z"),
				sortOrder: 3,
				notes: "Del mes"
			});

			const response = await postItem(
				authorization,
				transaction.id,
				validItem()
			);

			expect(response.body).toMatchObject({
				description: "Compras",
				shareType: "percent",
				shareValue: 40,
				paid: true,
				paidAt: "2026-09-05T22:10:00.000Z",
				sortOrder: 3,
				notes: "Del mes"
			});
			expect(await transactionById(transaction.id)).toMatchObject({
				description: "Compras",
				paid: true,
				sortOrder: 3,
				notes: "Del mes"
			});
		});

		it("lists the row with the new item in the month", async () => {
			const { authorization, transaction } = await setupRow();

			await postItem(authorization, transaction.id, validItem());

			const [row] = (await getTransactions(authorization))
				.body as TransactionBody[];
			expect(row.items).toHaveLength(1);
			expect(row.amount).toBe(45_990);
		});

		it("accepts the id of the row in uppercase", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(
				authorization,
				transaction.id.toUpperCase(),
				validItem()
			);

			expect(response.status).toBe(201);
			expect((response.body as TransactionBody).id).toBe(transaction.id);
		});

		it("creates the items of a row ordered by date, creation and id in the response", async () => {
			const { authorization, transaction } = await setupRow();

			await postItem(
				authorization,
				transaction.id,
				validItem({ description: "Tarde", date: "2026-09-20" })
			);
			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ description: "Temprano", date: "2026-09-02" })
			);

			expect(
				(response.body as TransactionBody).items.map(
					({ description }) => description
				)
			).toEqual(["Temprano", "Tarde"]);
		});
	});

	describe("the amount of the row", () => {
		it("replaces a manual amount with the sum of the items", async () => {
			const { authorization, transaction } = await setupRow({
				amount: 500
			});

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ amount: 1000 })
			);

			expect((response.body as TransactionBody).amount).toBe(1000);
			expect((await transactionById(transaction.id))?.amount).toBe(1000);
		});

		it("adds each new item to the sum, with negative amounts", async () => {
			const { authorization, transaction } = await setupRow({
				amount: 0
			});

			await postItem(
				authorization,
				transaction.id,
				validItem({ amount: 1000 })
			);
			const second = await postItem(
				authorization,
				transaction.id,
				validItem({ amount: -250, date: "2026-09-04" })
			);
			const third = await postItem(
				authorization,
				transaction.id,
				validItem({ amount: 0, date: "2026-09-05" })
			);

			expect((second.body as TransactionBody).amount).toBe(750);
			expect((third.body as TransactionBody).amount).toBe(750);
			expect((await transactionById(transaction.id))?.amount).toBe(750);
			expect(await itemsOf(transaction.id)).toHaveLength(3);
		});

		it("recalculates a row that already had items from the stored items and not from its amount", async () => {
			const { authorization, transaction } = await setupRowWithItems([
				{ amount: 1000 },
				{ amount: 500 }
			]);

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ amount: 100 })
			);

			expect((response.body as TransactionBody).amount).toBe(1600);
		});

		it("leaves the amount of the other rows alone", async () => {
			const { authorization, section, transaction } = await setupRow();
			const other = await createTransaction(section.id, { amount: 777 });

			await postItem(authorization, transaction.id, validItem());

			expect((await transactionById(other.id))?.amount).toBe(777);
		});

		it("adds items whose sum is exactly the largest safe integer", async () => {
			const { authorization, transaction } = await setupRowWithItems([
				{ amount: MAX_AMOUNT - 5 }
			]);

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ amount: 5 })
			);

			expect(response.status).toBe(201);
			expect((response.body as TransactionBody).amount).toBe(MAX_AMOUNT);
			expect((await transactionById(transaction.id))?.amount).toBe(
				MAX_AMOUNT
			);
		});

		it("adds items whose sum is exactly the smallest safe integer", async () => {
			const { authorization, transaction } = await setupRowWithItems([
				{ amount: -MAX_AMOUNT + 5 }
			]);

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ amount: -5 })
			);

			expect(response.status).toBe(201);
			expect((response.body as TransactionBody).amount).toBe(-MAX_AMOUNT);
		});

		it("cancels a huge item with its opposite", async () => {
			const { authorization, transaction } = await setupRowWithItems([
				{ amount: MAX_AMOUNT }
			]);

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ amount: -MAX_AMOUNT })
			);

			expect(response.status).toBe(201);
			expect((response.body as TransactionBody).amount).toBe(0);
		});

		it("answers 422 TRANSACTION_AMOUNT_OUT_OF_RANGE when the sum passes the largest safe integer and saves nothing", async () => {
			const { authorization, transaction } = await setupRowWithItems([
				{ amount: MAX_AMOUNT }
			]);

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ amount: 1 })
			);

			expect(response.status).toBe(422);
			expect(response.body).toEqual({
				statusCode: 422,
				code: "TRANSACTION_AMOUNT_OUT_OF_RANGE",
				message: "The sum of the items is out of the allowed range"
			});
			expect(await itemsOf(transaction.id)).toHaveLength(1);
			expect((await transactionById(transaction.id))?.amount).toBe(
				MAX_AMOUNT
			);
		});

		it("answers 422 TRANSACTION_AMOUNT_OUT_OF_RANGE when the sum passes the smallest safe integer and saves nothing", async () => {
			const { authorization, transaction } = await setupRowWithItems([
				{ amount: -MAX_AMOUNT }
			]);

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ amount: -1 })
			);

			expectError(response, 422, "TRANSACTION_AMOUNT_OUT_OF_RANGE");
			expect(await itemsOf(transaction.id)).toHaveLength(1);
			expect((await transactionById(transaction.id))?.amount).toBe(
				-MAX_AMOUNT
			);
		});

		it("answers 422 TRANSACTION_AMOUNT_OUT_OF_RANGE for two huge items added together", async () => {
			const { authorization, transaction } = await setupRow({
				amount: 0
			});
			await postItem(
				authorization,
				transaction.id,
				validItem({ amount: MAX_AMOUNT })
			);

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ amount: MAX_AMOUNT, date: "2026-09-04" })
			);

			expectError(response, 422, "TRANSACTION_AMOUNT_OUT_OF_RANGE");
			expect(await itemsOf(transaction.id)).toHaveLength(1);
		});

		it("answers 422 TRANSACTION_SHARE_OUT_OF_RANGE when the shares pass the largest safe integer and saves nothing", async () => {
			const { authorization, transaction } = await setupRowWithItems([
				{ amount: MAX_AMOUNT },
				{ amount: -MAX_AMOUNT, shareType: "fixed", shareValue: 0 }
			]);

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ amount: 2 })
			);

			expect(response.status).toBe(422);
			expect(response.body).toEqual({
				statusCode: 422,
				code: "TRANSACTION_SHARE_OUT_OF_RANGE",
				message:
					"The sum of the item shares is out of the allowed range"
			});
			expect(await itemsOf(transaction.id)).toHaveLength(2);
			expect((await transactionById(transaction.id))?.amount).toBe(0);
		});

		it("answers 422 TRANSACTION_SHARE_OUT_OF_RANGE when the shares pass the smallest safe integer and saves nothing", async () => {
			const { authorization, transaction } = await setupRowWithItems([
				{ amount: -MAX_AMOUNT },
				{ amount: MAX_AMOUNT, shareType: "percent", shareValue: 0 }
			]);

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ amount: -1 })
			);

			expectError(response, 422, "TRANSACTION_SHARE_OUT_OF_RANGE");
			expect(await itemsOf(transaction.id)).toHaveLength(2);
			expect((await transactionById(transaction.id))?.amount).toBe(0);
		});

		it("accepts shares that add up to exactly the largest safe integer", async () => {
			const { authorization, transaction } = await setupRowWithItems([
				{ amount: MAX_AMOUNT - 1 },
				{ amount: -MAX_AMOUNT, shareType: "fixed", shareValue: 0 }
			]);

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ amount: 1 })
			);

			expect(response.status).toBe(201);
			expect(response.body).toMatchObject({
				amount: 0,
				myShare: MAX_AMOUNT
			});
		});
	});

	describe("myShare", () => {
		it.each(ITEM_SHARE_CASES)(
			"computes %s in the item and in the row",
			async (_label, amount, shareType, shareValue, expected) => {
				const { authorization, transaction } = await setupRow(
					{ shareType: "fixed", shareValue: 1 },
					{ shareType: "percent", shareValue: 10 }
				);

				const response = await postItem(
					authorization,
					transaction.id,
					validItem({ amount, shareType, shareValue })
				);

				expect(response.status).toBe(201);
				const body = response.body as TransactionBody;
				expect(body.items[0].myShare).toBe(expected);
				expect(body.myShare).toBe(expected);
			}
		);

		it("counts an item with no share in full and ignores the share of the row and the section", async () => {
			const { authorization, transaction } = await setupRow(
				{ shareType: "fixed", shareValue: 1 },
				{ shareType: "percent", shareValue: 10 }
			);

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ amount: 1000 })
			);

			const body = response.body as TransactionBody;
			expect(body.items[0].myShare).toBe(1000);
			expect(body.myShare).toBe(1000);
		});

		it("adds up the share of each item in the row", async () => {
			const { authorization, transaction } = await setupRow({
				amount: 0
			});

			await postItem(
				authorization,
				transaction.id,
				validItem({ amount: 1000, date: "2026-09-01" })
			);
			await postItem(
				authorization,
				transaction.id,
				validItem({
					amount: 500,
					shareType: "percent",
					shareValue: 50,
					date: "2026-09-02"
				})
			);
			const response = await postItem(
				authorization,
				transaction.id,
				validItem({
					amount: -400,
					shareType: "fixed",
					shareValue: 100,
					date: "2026-09-03"
				})
			);

			const body = response.body as TransactionBody;
			expect(body.amount).toBe(1100);
			expect(body.items.map(({ myShare }) => myShare)).toEqual([
				1000, 250, -100
			]);
			expect(body.myShare).toBe(1150);
		});

		it("accepts both fields null as an item that is not split", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ shareType: null, shareValue: null })
			);

			expect(response.status).toBe(201);
			expect((response.body as TransactionBody).items[0]).toMatchObject({
				shareType: null,
				shareValue: null,
				myShare: 45_990
			});
		});

		it.each([0, 1, 50, 100])("accepts %p percent", async shareValue => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ shareType: "percent", shareValue })
			);

			expect(response.status).toBe(201);
			expect((response.body as TransactionBody).items[0]).toMatchObject({
				shareType: "percent",
				shareValue
			});
		});

		it.each([0, 150_000, 2_147_483_648, MAX_AMOUNT])(
			"accepts the fixed amount %p and stores it exactly",
			async shareValue => {
				const { authorization, transaction } = await setupRow();

				const response = await postItem(
					authorization,
					transaction.id,
					validItem({ shareType: "fixed", shareValue })
				);

				expect(response.status).toBe(201);
				const [stored] = await itemsOf(transaction.id);
				expect(stored.shareType).toBe("fixed");
				expect(stored.shareValue).toBe(shareValue);
			}
		);

		it.each(INVALID_SHARES)(
			"answers 422 INVALID_SHARE for %s and saves nothing",
			async (_label, share) => {
				const { authorization, transaction } = await setupRow({
					amount: 300
				});

				const response = await postItem(
					authorization,
					transaction.id,
					validItem(share)
				);

				expectError(response, 422, "INVALID_SHARE");
				expect(await itemsOf(transaction.id)).toHaveLength(0);
				expect((await transactionById(transaction.id))?.amount).toBe(
					300
				);
			}
		);

		it("answers INVALID_SHARE with the Spanish message of the share error", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ shareType: "percent", shareValue: 101 })
			);

			expect(response.body).toEqual({
				statusCode: 422,
				code: "INVALID_SHARE",
				message: "The share is not valid for that share type"
			});
		});

		it.each(["percent", "fixed"])(
			"answers 422 VALIDATION_FAILED for a negative %s share",
			async shareType => {
				const { authorization, transaction } = await setupRow();

				const response = await postItem(
					authorization,
					transaction.id,
					validItem({ shareType, shareValue: -1 })
				);

				expectValidationError(response, ["shareValue"]);
			}
		);
	});

	describe("date", () => {
		it.each(ACCEPTED_DATES)(
			"accepts the date %s and gives it back unchanged",
			async date => {
				const { authorization, transaction } = await setupRow();

				const response = await postItem(
					authorization,
					transaction.id,
					validItem({ date })
				);

				expect(response.status).toBe(201);
				expect((response.body as TransactionBody).items[0].date).toBe(
					date
				);
				expect((await itemsOf(transaction.id))[0].date).toBe(date);
				const [row] = (await getTransactions(authorization))
					.body as TransactionBody[];
				expect(row.items[0].date).toBe(date);
			}
		);

		it.each(INVALID_DATES)(
			"answers 422 for the date %j and saves nothing",
			async date => {
				const { authorization, transaction } = await setupRow({
					amount: 300
				});

				const response = await postItem(
					authorization,
					transaction.id,
					validItem({ date })
				);

				expectValidationError(response, ["date"]);
				expect(await itemsOf(transaction.id)).toHaveLength(0);
				expect((await transactionById(transaction.id))?.amount).toBe(
					300
				);
			}
		);

		it("never answers 500 for the year zero", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ date: "0000-01-01" })
			);

			expect([201, 422]).toContain(response.status);
		});

		it("accepts dates outside the month of the row", async () => {
			const { authorization, transaction } = await setupRow();

			const before = await postItem(
				authorization,
				transaction.id,
				validItem({ date: "2026-08-31" })
			);
			const after = await postItem(
				authorization,
				transaction.id,
				validItem({ date: "2026-10-01" })
			);

			expect(before.status).toBe(201);
			expect(after.status).toBe(201);
			expect(await itemsOf(transaction.id)).toHaveLength(2);
		});
	});

	describe("description and amount", () => {
		it("trims the description", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ description: "   Supermercado \t" })
			);

			expect(
				(response.body as TransactionBody).items[0].description
			).toBe("Supermercado");
			expect((await itemsOf(transaction.id))[0].description).toBe(
				"Supermercado"
			);
		});

		it("accepts a description of 200 characters and rejects one of 201", async () => {
			const { authorization, transaction } = await setupRow();

			const accepted = await postItem(
				authorization,
				transaction.id,
				validItem({ description: "a".repeat(MAX_DESCRIPTION_LENGTH) })
			);
			const rejected = await postItem(
				authorization,
				transaction.id,
				validItem({
					description: "a".repeat(MAX_DESCRIPTION_LENGTH + 1)
				})
			);

			expect(accepted.status).toBe(201);
			expectValidationError(rejected, ["description"]);
			expect(await itemsOf(transaction.id)).toHaveLength(1);
		});

		it("measures the 200 characters of the description after trimming", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({
					description: `  ${"a".repeat(MAX_DESCRIPTION_LENGTH)}  `
				})
			);

			expect(response.status).toBe(201);
		});

		it("counts characters and not bytes: accepts 200 ñ and rejects 201", async () => {
			const { authorization, transaction } = await setupRow();

			const accepted = await postItem(
				authorization,
				transaction.id,
				validItem({ description: "ñ".repeat(MAX_DESCRIPTION_LENGTH) })
			);
			const rejected = await postItem(
				authorization,
				transaction.id,
				validItem({
					description: "ñ".repeat(MAX_DESCRIPTION_LENGTH + 1)
				})
			);

			expect(accepted.status).toBe(201);
			expectValidationError(rejected, ["description"]);
		});

		it("counts each emoji as one character: accepts 200 and rejects 201", async () => {
			const { authorization, transaction } = await setupRow();
			const atLimit = `a${"😀".repeat(MAX_DESCRIPTION_LENGTH - 1)}`;

			const accepted = await postItem(
				authorization,
				transaction.id,
				validItem({ description: atLimit })
			);
			const rejected = await postItem(
				authorization,
				transaction.id,
				validItem({ description: `${atLimit}😀` })
			);

			expect(accepted.status).toBe(201);
			expectValidationError(rejected, ["description"]);
		});

		it.each(["A", "9", "ñ", "¡Hola!", "Привет", "日本語", "🏠 Casa"])(
			"accepts the description %p, which has a letter or a number",
			async description => {
				const { authorization, transaction } = await setupRow();

				const response = await postItem(
					authorization,
					transaction.id,
					validItem({ description })
				);

				expect(response.status).toBe(201);
				expect(
					(response.body as TransactionBody).items[0].description
				).toBe(description);
			}
		);

		it("stores SQL and HTML text literally", async () => {
			const { authorization, transaction } = await setupRow();
			const sql = "Robert'); DROP TABLE transaction_items;--";
			const html = "<script>alert(1)</script>";

			await postItem(
				authorization,
				transaction.id,
				validItem({ description: sql, date: "2026-09-01" })
			);
			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ description: html, date: "2026-09-02" })
			);

			expect(
				(response.body as TransactionBody).items.map(
					({ description }) => description
				)
			).toEqual([sql, html]);
		});

		it("keeps line breaks, tabs, double spaces, case and accents inside the text", async () => {
			const { authorization, transaction } = await setupRow();
			const description = "ÑANDÚ Pingüino\r\n  linea\tdos";

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ description })
			);

			expect(
				(response.body as TransactionBody).items[0].description
			).toBe(description);
		});

		it("answers 422 for a description with the null character", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ description: "ab\u0000cd" })
			);

			expectValidationError(response, ["description"]);
			expect(await itemsOf(transaction.id)).toHaveLength(0);
		});

		it.each([0, 1, -1, 45_990, MAX_AMOUNT, -MAX_AMOUNT])(
			"accepts the amount %p and stores it exactly",
			async amount => {
				const { authorization, transaction } = await setupRow();

				const response = await postItem(
					authorization,
					transaction.id,
					validItem({ amount })
				);

				expect(response.status).toBe(201);
				expect((response.body as TransactionBody).items[0].amount).toBe(
					amount
				);
				expect((await itemsOf(transaction.id))[0].amount).toBe(amount);
				expect((await transactionById(transaction.id))?.amount).toBe(
					amount
				);
			}
		);

		it.each([MAX_AMOUNT + 1, -(MAX_AMOUNT + 1), 1e20, -1e20])(
			"answers 422 and never 500 for the amount %p",
			async amount => {
				const { authorization, transaction } = await setupRow();

				const response = await postItem(
					authorization,
					transaction.id,
					validItem({ amount })
				);

				expectValidationError(response, ["amount"]);
				expect(await itemsOf(transaction.id)).toHaveLength(0);
			}
		);
	});

	describe("invalid bodies", () => {
		const cases = Object.entries(CONTRACT_INVALID_VALUES).flatMap(
			([field, values]) =>
				values.map(value => [field, value] as [string, unknown])
		);

		it.each(cases)("answers 422 for %s = %j", async (field, value) => {
			const { authorization, transaction } = await setupRow({
				amount: 300
			});

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ [field]: value })
			);

			expectValidationError(response, [field]);
			expect(await itemsOf(transaction.id)).toHaveLength(0);
			expect((await transactionById(transaction.id))?.amount).toBe(300);
		});

		it("answers 422 for an empty object, naming the required fields", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(authorization, transaction.id, {});

			expectValidationError(response, ["description", "amount", "date"]);
		});

		it.each(["description", "amount", "date"])(
			"answers 422 for a missing %s",
			async field => {
				const { authorization, transaction } = await setupRow();
				const { [field]: _omitted, ...body } = validItem() as Record<
					string,
					unknown
				>;

				const response = await postItem(
					authorization,
					transaction.id,
					body
				);

				expectValidationError(response, [field]);
				expect(await itemsOf(transaction.id)).toHaveLength(0);
			}
		);

		it.each(FORBIDDEN_FIELDS)(
			"answers 422 for the extra field %s",
			async (field, value) => {
				const { authorization, transaction } = await setupRow();

				const response = await postItem(
					authorization,
					transaction.id,
					validItem({ [field]: value })
				);

				expectUnknownFields(response, [field]);
				expect(await itemsOf(transaction.id)).toHaveLength(0);
			}
		);

		it("answers 415 for a plain text body", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await api()
				.post(itemsPath(YEAR, MONTH, transaction.id))
				.set("Authorization", authorization)
				.set("Content-Type", "text/plain")
				.send("description=Super&amount=100");

			expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
		});

		it("answers 400 for a body that is not valid JSON", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await api()
				.post(itemsPath(YEAR, MONTH, transaction.id))
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("{description: 'Super', amount:");

			expectError(response, 400, "BAD_REQUEST");
			expect(await itemsOf(transaction.id)).toHaveLength(0);
		});
	});

	describe("lookup", () => {
		it("answers 404 TRANSACTION_NOT_FOUND for an unknown row and saves nothing", async () => {
			const { authorization } = await setupRow();

			const response = await postItem(
				authorization,
				UNKNOWN_ID,
				validItem()
			);

			expectError(response, 404, "TRANSACTION_NOT_FOUND");
			expect(await countOf(TransactionItem)).toBe(0);
		});

		it("answers 404 TRANSACTION_NOT_FOUND for a row of another month of the user and saves nothing", async () => {
			const { user, authorization } = await setupMonth();
			const otherPeriod = await createPeriod(user.id, YEAR, MONTH + 1);
			const row = await createTransaction(
				(await createSection(otherPeriod.id)).id
			);

			const response = await postItem(authorization, row.id, validItem());

			expectError(response, 404, "TRANSACTION_NOT_FOUND");
			expect(await itemsOf(row.id)).toHaveLength(0);
		});

		it("answers 404 TRANSACTION_NOT_FOUND for a row of another user in the same month and saves nothing", async () => {
			const { authorization } = await setupMonth();
			const other = await setupRow();

			const response = await postItem(
				authorization,
				other.transaction.id,
				validItem()
			);

			expectError(response, 404, "TRANSACTION_NOT_FOUND");
			expect(await itemsOf(other.transaction.id)).toHaveLength(0);
			expect((await transactionById(other.transaction.id))?.amount).toBe(
				950_000
			);
		});

		it("answers 404 PERIOD_NOT_FOUND for the month of another user only", async () => {
			const { authorization } = await createUserWithSession();
			const other = await setupRow();

			const response = await postItem(
				authorization,
				other.transaction.id,
				validItem()
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
		});

		it("answers 404 PERIOD_NOT_FOUND when the month does not exist", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(
				authorization,
				transaction.id,
				validItem(),
				YEAR,
				MONTH + 1
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
			expect(await countOf(TransactionItem)).toBe(0);
		});

		it.each([
			"period",
			"user",
			"section",
			"item",
			"another user row"
		] as const)(
			"answers 404 TRANSACTION_NOT_FOUND for the id of a %s as the row",
			async kind => {
				const { user, authorization, periodId, section, transaction } =
					await setupRow();
				const item = await createTransactionItem(transaction.id);
				const other = await setupRow();
				const ids = {
					period: periodId,
					user: user.id,
					section: section.id,
					item: item.id,
					"another user row": other.transaction.id
				};

				const response = await postItem(
					authorization,
					ids[kind],
					validItem()
				);

				expectError(response, 404, "TRANSACTION_NOT_FOUND");
				expect(await countOf(TransactionItem)).toBe(1);
			}
		);

		it.each(NOT_UUIDS)("answers 400 for the row id %p", async id => {
			const { authorization } = await setupRow();

			expectError(
				await postItem(authorization, id, validItem()),
				400,
				"BAD_REQUEST"
			);
		});

		it.each(MALFORMED_IDS)("answers 400 for the row id %p", async id => {
			const { authorization } = await setupRow();

			expectError(
				await postItem(authorization, id, validItem()),
				400,
				"BAD_REQUEST"
			);
		});

		it.each(INVALID_MONTHS)("answers 400 for the month %p", async month => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(
				authorization,
				transaction.id,
				validItem(),
				YEAR,
				month
			);

			expectError(response, 400);
			expect(await countOf(TransactionItem)).toBe(0);
		});

		it.each(INVALID_YEARS)("answers 400 for the year %p", async year => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(
				authorization,
				transaction.id,
				validItem(),
				year,
				MONTH
			);

			expectError(response, 400);
			expect(await countOf(TransactionItem)).toBe(0);
		});
	});
});

describe("POST /v1/periods/:year/:month/transactions/:id/items with unexpected input", () => {
	describe("repeated and parallel requests", () => {
		it("creates two items for the same body sent twice as a double click", async () => {
			const { authorization, transaction } = await setupRow({
				amount: 0
			});

			const first = await postItem(
				authorization,
				transaction.id,
				validItem()
			);
			const second = await postItem(
				authorization,
				transaction.id,
				validItem()
			);

			expect(first.status).toBe(201);
			expect(second.status).toBe(201);
			expect(await itemsOf(transaction.id)).toHaveLength(2);
			expect((second.body as TransactionBody).amount).toBe(91_980);
			expect((await transactionById(transaction.id))?.amount).toBe(
				91_980
			);
		});

		it("keeps the amount equal to the sum of the items for ten parallel posts", async () => {
			const { authorization, transaction } = await setupRow({
				amount: 0
			});
			const amounts = [
				100, 200, 300, 400, 500, 600, 700, 800, 900, -1000
			];

			const responses = await Promise.all(
				amounts.map((amount, index) =>
					postItem(
						authorization,
						transaction.id,
						validItem({ amount, date: `2026-09-${10 + index}` })
					)
				)
			);

			const statuses = responses.map(({ status }) => status);
			expect(statuses).not.toContain(500);
			expect(statuses.every(status => status === 201)).toBe(true);
			const stored = await itemsOf(transaction.id);
			expect(stored).toHaveLength(10);
			expect((await transactionById(transaction.id))?.amount).toBe(3500);
			await expectAmountEqualsItems(transaction.id);
		});

		it("keeps the amount equal to the sum of the items for parallel posts with huge amounts", async () => {
			const { authorization, transaction } = await setupRow({
				amount: 0
			});
			const amounts = [
				MAX_AMOUNT,
				MAX_AMOUNT,
				-MAX_AMOUNT,
				1,
				-1,
				MAX_AMOUNT
			];

			const responses = await Promise.all(
				amounts.map(amount =>
					postItem(
						authorization,
						transaction.id,
						validItem({ amount })
					)
				)
			);

			const statuses = responses.map(({ status }) => status);
			expect(statuses).not.toContain(500);
			expect(statuses.every(status => [201, 422].includes(status))).toBe(
				true
			);
			const stored = await itemsOf(transaction.id);
			expect(stored).toHaveLength(
				statuses.filter(status => status === 201).length
			);
			const total = stored.reduce((sum, { amount }) => sum + amount, 0);
			expect(Math.abs(total)).toBeLessThanOrEqual(MAX_AMOUNT);
			await expectAmountEqualsItems(transaction.id);
		});

		it("keeps each row with the sum of its own items when two rows get items at once", async () => {
			const { authorization, section, transaction } = await setupRow({
				amount: 0
			});
			const sibling = await createTransaction(section.id, { amount: 0 });

			const responses = await Promise.all(
				[1, 2, 3, 4, 5].flatMap(multiplier => [
					postItem(
						authorization,
						transaction.id,
						validItem({ amount: multiplier * 10 })
					),
					postItem(
						authorization,
						sibling.id,
						validItem({ amount: multiplier * 1000 })
					)
				])
			);

			expect(responses.every(({ status }) => status === 201)).toBe(true);
			expect((await transactionById(transaction.id))?.amount).toBe(150);
			expect((await transactionById(sibling.id))?.amount).toBe(15_000);
			await expectAmountEqualsItems(transaction.id);
			await expectAmountEqualsItems(sibling.id);
		});

		it("keeps the amount equal to the sum of the items when items are created, edited and deleted at once", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([
					{ amount: 100 },
					{ amount: 200 },
					{ amount: 300 }
				]);

			const responses = await Promise.all([
				postItem(
					authorization,
					transaction.id,
					validItem({ amount: 40 })
				),
				postItem(
					authorization,
					transaction.id,
					validItem({ amount: 50 })
				),
				patchItem(authorization, transaction.id, items[0].id, {
					amount: 1
				}),
				deleteItem(authorization, transaction.id, items[1].id)
			]);

			expect(responses.map(({ status }) => status)).toEqual([
				201, 201, 200, 204
			]);
			expect(await itemsOf(transaction.id)).toHaveLength(4);
			await expectAmountEqualsItems(transaction.id);
		});

		it("never leaves a row with items and a different amount when the amount of the row is edited while an item is created", async () => {
			const { authorization, transaction } = await setupRow({
				amount: 500
			});

			const [created, edited] = await Promise.all([
				postItem(
					authorization,
					transaction.id,
					validItem({ amount: 100 })
				),
				api()
					.patch(
						`/v1/periods/${YEAR}/${MONTH}/transactions/${transaction.id}`
					)
					.set("Authorization", authorization)
					.send({ amount: 777 })
			]);

			expect(created.status).toBe(201);
			expect([200, 409]).toContain(edited.status);
			expect(await itemsOf(transaction.id)).toHaveLength(1);
			await expectAmountEqualsItems(transaction.id);
		});

		it("never answers 500 when the row is deleted while an item is being created", async () => {
			const { authorization, transaction } = await setupRow();

			const [created, deleted] = await Promise.all([
				postItem(authorization, transaction.id, validItem()),
				api()
					.delete(
						`/v1/periods/${YEAR}/${MONTH}/transactions/${transaction.id}`
					)
					.set("Authorization", authorization)
			]);

			expect([201, 404]).toContain(created.status);
			expect(deleted.status).toBe(204);
			expect(await countOf(TransactionItem)).toBe(0);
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
				const { authorization, transaction } = await setupRow({
					amount: 300
				});

				const response = await postItem(
					authorization,
					transaction.id,
					validItem({ [field]: value })
				);

				expectValidationError(response, [field]);
				expect(await itemsOf(transaction.id)).toHaveLength(0);
				expect((await transactionById(transaction.id))?.amount).toBe(
					300
				);
			}
		);

		it("answers 400 for a JSON null body", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await api()
				.post(itemsPath(YEAR, MONTH, transaction.id))
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("null");

			expectError(response, 400, "BAD_REQUEST");
			expect(await countOf(TransactionItem)).toBe(0);
		});

		it("answers 422 for a JSON array instead of an object", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(authorization, transaction.id, [
				validItem()
			]);

			expectError(response, 422, "VALIDATION_FAILED");
			expect(await countOf(TransactionItem)).toBe(0);
		});

		it("answers 422 when the request has no body", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await api()
				.post(itemsPath(YEAR, MONTH, transaction.id))
				.set("Authorization", authorization);

			expectError(response, 422, "VALIDATION_FAILED");
		});

		it("answers 413 for a body over the size limit and saves nothing", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(
				authorization,
				transaction.id,
				validItem({ description: "d".repeat(200_000) })
			);

			expectError(response, 413, "PAYLOAD_TOO_LARGE");
			expect(await countOf(TransactionItem)).toBe(0);
		});
	});

	describe("rows and months deleted meanwhile", () => {
		it("answers 404 for a row another tab just deleted and saves nothing", async () => {
			const { authorization, transaction } = await setupRow();
			await deleteRow(authorization, transaction.id);

			const response = await postItem(
				authorization,
				transaction.id,
				validItem()
			);

			expectError(response, 404, "TRANSACTION_NOT_FOUND");
			expect(await countOf(TransactionItem)).toBe(0);
		});

		it("answers 404 for a month another tab just deleted and saves nothing", async () => {
			const { authorization, transaction } = await setupRow();
			await deletePeriod(authorization);

			const response = await postItem(
				authorization,
				transaction.id,
				validItem()
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
			expect(await countOf(TransactionItem)).toBe(0);
		});
	});

	describe("manipulated urls", () => {
		it("creates the item with a trailing slash", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await api()
				.post(`${itemsPath(YEAR, MONTH, transaction.id)}/`)
				.set("Authorization", authorization)
				.send(validItem());

			expect(response.status).toBe(201);
			expect(await itemsOf(transaction.id)).toHaveLength(1);
		});

		it("creates the item in the month written with leading zeros", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(
				authorization,
				transaction.id,
				validItem(),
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
		])("answers 400 for %s and saves nothing", async (_, month, code) => {
			const { authorization, transaction } = await setupRow();

			const response = await postItem(
				authorization,
				transaction.id,
				validItem(),
				YEAR,
				month
			);

			expectError(response, 400, code);
			expect(await countOf(TransactionItem)).toBe(0);
		});

		it("ignores a transactionId in the query string and creates the item in the row of the path", async () => {
			const { authorization, transaction } = await setupRow();
			const other = await setupRow();

			const response = await api()
				.post(itemsPath(YEAR, MONTH, transaction.id))
				.query({ transactionId: other.transaction.id })
				.set("Authorization", authorization)
				.send(validItem());

			expect(response.status).toBe(201);
			expect(await itemsOf(transaction.id)).toHaveLength(1);
			expect(await itemsOf(other.transaction.id)).toHaveLength(0);
		});
	});

	describe("sessions that changed meanwhile", () => {
		it("rejects the token of a user deactivated meanwhile and saves nothing", async () => {
			const { user, authorization, transaction } = await setupRow();
			await usersRepository().softDelete(user.id);

			const response = await postItem(
				authorization,
				transaction.id,
				validItem()
			);

			expectError(response, 401, "UNAUTHORIZED");
			expect(await countOf(TransactionItem)).toBe(0);
		});

		it("creates the item after the admin role is removed meanwhile", async () => {
			const { user, authorization, transaction } = await setupRow(
				{},
				{},
				{ isAdmin: true }
			);
			await usersRepository().update(user.id, { isAdmin: false });

			const response = await postItem(
				authorization,
				transaction.id,
				validItem()
			);

			expect(response.status).toBe(201);
		});

		it("creates the item with the same token after the password is reset meanwhile", async () => {
			const { user, authorization, transaction } = await setupRow();
			await usersRepository().update(user.id, {
				password: "$2b$04$another-not-real-hash"
			});

			const response = await postItem(
				authorization,
				transaction.id,
				validItem()
			);

			expect(response.status).toBe(201);
		});
	});
});

describe("PATCH /v1/periods/:year/:month/transactions/:id/items/:itemId", () => {
	describe("editing", () => {
		it.each([
			["description", "Feria"],
			["amount", 1500],
			["date", "2026-10-02"]
		])(
			"edits %s, answers the whole row and persists it",
			async (field, value) => {
				const { authorization, section, transaction, items } =
					await setupRowWithItems([storedItemSeed()]);

				const response = await patchItem(
					authorization,
					transaction.id,
					items[0].id,
					{ [field]: value }
				);

				expect(response.status).toBe(200);
				expect(keysOf(response.body)).toEqual(
					TRANSACTION_RESPONSE_KEYS
				);
				const body = response.body as TransactionBody;
				expect(body).toMatchObject({
					id: transaction.id,
					sectionId: section.id,
					description: "Compras"
				});
				expect(keysOf(body.items[0])).toEqual(ITEM_RESPONSE_KEYS);
				expect(body.items[0]).toMatchObject({
					id: items[0].id,
					...storedItemSeed(),
					[field]: value
				});
				expect((await itemsOf(transaction.id))[0]).toMatchObject({
					...storedItemSeed(),
					[field]: value
				});
			}
		);

		it("edits every allowed field at once", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([storedItemSeed()]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{
					description: "Feria",
					amount: -300,
					date: "2026-10-02",
					shareType: "fixed",
					shareValue: 100
				}
			);

			expect(response.status).toBe(200);
			const body = response.body as TransactionBody;
			expect(body.items).toEqual([
				{
					id: items[0].id,
					description: "Feria",
					amount: -300,
					shareType: "fixed",
					shareValue: 100,
					myShare: -100,
					date: "2026-10-02"
				}
			]);
			expect(body.amount).toBe(-300);
			expect(body.myShare).toBe(-100);
		});

		it("answers 200 with the row unchanged for an empty body", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([storedItemSeed()]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{}
			);

			expect(response.status).toBe(200);
			expect((response.body as TransactionBody).items[0]).toMatchObject(
				storedItemSeed()
			);
			expect((await itemsOf(transaction.id))[0]).toMatchObject(
				storedItemSeed()
			);
			expect((await transactionById(transaction.id))?.amount).toBe(1000);
		});

		it("answers 200 with the row unchanged when the request has no body", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([storedItemSeed()]);

			const response = await api()
				.patch(itemPath(YEAR, MONTH, transaction.id, items[0].id))
				.set("Authorization", authorization);

			expect(response.status).toBe(200);
			expect(
				(response.body as TransactionBody).items[0].description
			).toBe("Supermercado");
		});

		it("trims the description", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([storedItemSeed()]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description: "  Feria  " }
			);

			expect(
				(response.body as TransactionBody).items[0].description
			).toBe("Feria");
		});

		it("edits only the item named and leaves the other items alone", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([
					{ amount: 1000, description: "Uno" },
					{ amount: 500, description: "Dos" }
				]);

			await patchItem(authorization, transaction.id, items[0].id, {
				description: "Uno editado"
			});

			const stored = await itemsOf(transaction.id);
			expect(stored.map(({ description }) => description)).toEqual([
				"Uno editado",
				"Dos"
			]);
		});

		it("accepts a description of 200 characters and rejects one of 201", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([storedItemSeed()]);

			const accepted = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description: "a".repeat(MAX_DESCRIPTION_LENGTH) }
			);
			const rejected = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description: "b".repeat(MAX_DESCRIPTION_LENGTH + 1) }
			);

			expect(accepted.status).toBe(200);
			expectValidationError(rejected, ["description"]);
			expect((await itemsOf(transaction.id))[0].description).toBe(
				"a".repeat(MAX_DESCRIPTION_LENGTH)
			);
		});

		it.each(ACCEPTED_DATES)("accepts the date %s", async date => {
			const { authorization, transaction, items } =
				await setupRowWithItems([storedItemSeed()]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ date }
			);

			expect(response.status).toBe(200);
			expect((response.body as TransactionBody).items[0].date).toBe(date);
			expect((await itemsOf(transaction.id))[0].date).toBe(date);
		});

		it.each(INVALID_DATES)(
			"answers 422 for the date %j and changes nothing",
			async date => {
				const { authorization, transaction, items } =
					await setupRowWithItems([storedItemSeed()]);

				const response = await patchItem(
					authorization,
					transaction.id,
					items[0].id,
					{ date, description: "Cambio" }
				);

				expectValidationError(response, ["date"]);
				expect((await itemsOf(transaction.id))[0]).toMatchObject(
					storedItemSeed()
				);
			}
		);
	});

	describe("the amount of the row", () => {
		it("recalculates the amount of the row when the amount of an item changes", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 1000 }, { amount: 500 }]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ amount: 300 }
			);

			expect((response.body as TransactionBody).amount).toBe(800);
			expect((await transactionById(transaction.id))?.amount).toBe(800);
			await expectAmountEqualsItems(transaction.id);
		});

		it("recalculates the amount with an amount that turns negative or zero", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 1000 }, { amount: 500 }]);

			const negative = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ amount: -1000 }
			);
			const zero = await patchItem(
				authorization,
				transaction.id,
				items[1].id,
				{
					amount: 0
				}
			);

			expect((negative.body as TransactionBody).amount).toBe(-500);
			expect((zero.body as TransactionBody).amount).toBe(-1000);
		});

		it("recalculates the amount on every edit, even when the amount of the item is not sent", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 1000 }, { amount: 500 }], {
					amount: 1
				});

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description: "Solo nombre" }
			);

			expect((response.body as TransactionBody).amount).toBe(1500);
			expect((await transactionById(transaction.id))?.amount).toBe(1500);
		});

		it("leaves the amount of the other rows alone", async () => {
			const { authorization, section, transaction, items } =
				await setupRowWithItems([{ amount: 1000 }]);
			const sibling = await createTransaction(section.id, {
				amount: 777
			});
			await createTransactionItem(sibling.id, { amount: 777 });

			await patchItem(authorization, transaction.id, items[0].id, {
				amount: 5
			});

			expect((await transactionById(sibling.id))?.amount).toBe(777);
		});

		it("accepts an edit that leaves the sum at exactly the largest safe integer", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([
					{ amount: MAX_AMOUNT - 5 },
					{ amount: 5 }
				]);

			const same = await patchItem(
				authorization,
				transaction.id,
				items[1].id,
				{
					amount: 5
				}
			);
			const lower = await patchItem(
				authorization,
				transaction.id,
				items[1].id,
				{
					amount: -5
				}
			);

			expect(same.status).toBe(200);
			expect(lower.status).toBe(200);
			expect((lower.body as TransactionBody).amount).toBe(
				MAX_AMOUNT - 10
			);
		});

		it("answers 422 TRANSACTION_AMOUNT_OUT_OF_RANGE when the edit passes the largest safe integer and changes nothing", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([
					{ amount: MAX_AMOUNT - 5 },
					{ amount: 5 }
				]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[1].id,
				{ amount: 6, description: "Cambio" }
			);

			expectError(response, 422, "TRANSACTION_AMOUNT_OUT_OF_RANGE");
			const stored = await itemsOf(transaction.id);
			expect(stored[1]).toMatchObject({ amount: 5 });
			expect(stored[1].description).not.toBe("Cambio");
			expect((await transactionById(transaction.id))?.amount).toBe(
				MAX_AMOUNT
			);
		});

		it("answers 422 TRANSACTION_AMOUNT_OUT_OF_RANGE when the edit passes the smallest safe integer and changes nothing", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([
					{ amount: -(MAX_AMOUNT - 5) },
					{ amount: -5 }
				]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[1].id,
				{ amount: -6 }
			);

			expectError(response, 422, "TRANSACTION_AMOUNT_OUT_OF_RANGE");
			expect((await itemsOf(transaction.id))[1].amount).toBe(-5);
			expect((await transactionById(transaction.id))?.amount).toBe(
				-MAX_AMOUNT
			);
		});
		it("answers 422 TRANSACTION_SHARE_OUT_OF_RANGE when removing the share of an item passes the largest safe integer and changes nothing", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([
					{ amount: MAX_AMOUNT },
					{ amount: -MAX_AMOUNT, shareType: "fixed", shareValue: 0 },
					{ amount: 1, shareType: "percent", shareValue: 0 }
				]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[2].id,
				{ shareType: null, shareValue: null, description: "Cambio" }
			);

			expectError(response, 422, "TRANSACTION_SHARE_OUT_OF_RANGE");
			const stored = await itemsOf(transaction.id);
			expect(stored[2]).toMatchObject({
				shareType: "percent",
				shareValue: 0
			});
			expect(stored[2].description).not.toBe("Cambio");
		});
	});

	describe("share", () => {
		it("sets a share on an item that had none and updates myShare", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 1000 }]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ shareType: "percent", shareValue: 30 }
			);

			expect(response.status).toBe(200);
			const body = response.body as TransactionBody;
			expect(body.items[0]).toMatchObject({
				shareType: "percent",
				shareValue: 30,
				myShare: 300
			});
			expect(body.myShare).toBe(300);
			expect((await itemsOf(transaction.id))[0]).toMatchObject({
				shareType: "percent",
				shareValue: 30
			});
		});

		it("clears the share with both fields null and counts the item in full", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([
					{ amount: 1000, shareType: "fixed", shareValue: 100 }
				]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ shareType: null, shareValue: null }
			);

			expect(response.status).toBe(200);
			expect((response.body as TransactionBody).items[0]).toMatchObject({
				shareType: null,
				shareValue: null,
				myShare: 1000
			});
			expect((await itemsOf(transaction.id))[0]).toMatchObject({
				shareType: null,
				shareValue: null
			});
		});

		it("keeps the type and changes only the value", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([
					{ amount: 1000, shareType: "percent", shareValue: 50 }
				]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ shareValue: 80 }
			);

			expect((response.body as TransactionBody).items[0]).toMatchObject({
				shareType: "percent",
				shareValue: 80,
				myShare: 800
			});
		});

		it("keeps the value and changes only the type when it still fits", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([
					{ amount: 1000, shareType: "fixed", shareValue: 50 }
				]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ shareType: "percent" }
			);

			expect(response.status).toBe(200);
			expect((response.body as TransactionBody).items[0]).toMatchObject({
				shareType: "percent",
				shareValue: 50,
				myShare: 500
			});
		});

		it("applies the new amount to the stored share", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([
					{ amount: 1000, shareType: "percent", shareValue: 50 }
				]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ amount: 5 }
			);

			expect((response.body as TransactionBody).items[0].myShare).toBe(3);
		});

		it("accepts null for both fields on an item that has no share", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 1000 }]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ shareType: null, shareValue: null }
			);

			expect(response.status).toBe(200);
		});

		it("accepts a type null alone on an item that has no share", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 1000 }]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ shareType: null }
			);

			expect(response.status).toBe(200);
		});

		it.each(INVALID_SHARE_PATCHES)(
			"answers 422 INVALID_SHARE for %s and changes nothing",
			async (_label, stored, patch) => {
				const { authorization, transaction, items } =
					await setupRowWithItems([
						{ amount: 1000, description: "Original", ...stored }
					]);

				const response = await patchItem(
					authorization,
					transaction.id,
					items[0].id,
					{ ...patch, description: "Cambio" }
				);

				expectError(response, 422, "INVALID_SHARE");
				expect((await itemsOf(transaction.id))[0]).toMatchObject({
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
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 1000 }]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ shareType, shareValue }
			);

			expect(response.status).toBe(200);
			expect((response.body as TransactionBody).items[0]).toMatchObject({
				shareType,
				shareValue
			});
		});

		it("adds up the share of the items of the row after an edit", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([
					{ amount: 1000 },
					{ amount: 500, shareType: "percent", shareValue: 50 }
				]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ shareType: "fixed", shareValue: 100 }
			);

			expect((response.body as TransactionBody).myShare).toBe(350);
		});
	});

	describe("invalid bodies", () => {
		const cases = Object.entries(CONTRACT_INVALID_VALUES).flatMap(
			([field, values]) =>
				values.map(value => [field, value] as [string, unknown])
		);

		it.each(cases)("answers 422 for %s = %j", async (field, value) => {
			const { authorization, transaction, items } =
				await setupRowWithItems([storedItemSeed()]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ [field]: value }
			);

			expectValidationError(response, [field]);
			expect((await itemsOf(transaction.id))[0]).toMatchObject(
				storedItemSeed()
			);
			expect((await transactionById(transaction.id))?.amount).toBe(1000);
		});

		it.each(FORBIDDEN_FIELDS)(
			"answers 422 for the extra field %s and changes nothing",
			async (field, value) => {
				const { authorization, transaction, items } =
					await setupRowWithItems([storedItemSeed()]);

				const response = await patchItem(
					authorization,
					transaction.id,
					items[0].id,
					{ description: "Cambio", [field]: value }
				);

				expectUnknownFields(response, [field]);
				expect((await itemsOf(transaction.id))[0].description).toBe(
					"Supermercado"
				);
			}
		);

		it("answers 400 for a body that is not valid JSON", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([storedItemSeed()]);

			const response = await api()
				.patch(itemPath(YEAR, MONTH, transaction.id, items[0].id))
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("{description:");

			expectError(response, 400, "BAD_REQUEST");
		});

		it("answers 415 for a plain text body and changes nothing", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([storedItemSeed()]);

			const response = await api()
				.patch(itemPath(YEAR, MONTH, transaction.id, items[0].id))
				.set("Authorization", authorization)
				.set("Content-Type", "text/plain")
				.send("description=Cambio");

			expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
			expect((await itemsOf(transaction.id))[0].description).toBe(
				"Supermercado"
			);
		});
	});

	describe("lookup", () => {
		it("answers 404 TRANSACTION_ITEM_NOT_FOUND for an item of another row of the user and keeps it", async () => {
			const { authorization, section, transaction } = await setupRow();
			const sibling = await createTransaction(section.id);
			const foreign = await createTransactionItem(sibling.id);

			const response = await patchItem(
				authorization,
				transaction.id,
				foreign.id,
				{ description: "Cambio" }
			);

			expectError(response, 404, "TRANSACTION_ITEM_NOT_FOUND");
			expect((await itemsOf(sibling.id))[0].description).toBe(
				"Supermercado"
			);
		});

		it("answers 404 TRANSACTION_ITEM_NOT_FOUND for an item of a row of another user reached through an own row", async () => {
			const { authorization, transaction } = await setupRow();
			const other = await setupRowWithItems([{ amount: 100 }]);

			const response = await patchItem(
				authorization,
				transaction.id,
				other.items[0].id,
				{ description: "Cambio" }
			);

			expectError(response, 404, "TRANSACTION_ITEM_NOT_FOUND");
			expect((await itemsOf(other.transaction.id))[0].description).toBe(
				"Supermercado"
			);
		});

		it("answers 404 TRANSACTION_NOT_FOUND for the row of another user in the same month and keeps its item", async () => {
			const { authorization } = await setupMonth();
			const other = await setupRowWithItems([{ amount: 100 }]);

			const response = await patchItem(
				authorization,
				other.transaction.id,
				other.items[0].id,
				{ description: "Cambio" }
			);

			expectError(response, 404, "TRANSACTION_NOT_FOUND");
			expect((await itemsOf(other.transaction.id))[0].description).toBe(
				"Supermercado"
			);
		});

		it("answers 404 TRANSACTION_NOT_FOUND to an admin for the row of another user", async () => {
			const { authorization } = await setupMonth({ isAdmin: true });
			const other = await setupRowWithItems([{ amount: 100 }]);

			const response = await patchItem(
				authorization,
				other.transaction.id,
				other.items[0].id,
				{ description: "Cambio" }
			);

			expectError(response, 404, "TRANSACTION_NOT_FOUND");
		});

		it("answers 404 TRANSACTION_NOT_FOUND for a row of another month of the user", async () => {
			const { user, authorization } = await setupMonth();
			const otherPeriod = await createPeriod(user.id, YEAR, MONTH + 1);
			const row = await createTransaction(
				(await createSection(otherPeriod.id)).id
			);
			const item = await createTransactionItem(row.id);

			const response = await patchItem(authorization, row.id, item.id, {
				description: "Cambio"
			});

			expectError(response, 404, "TRANSACTION_NOT_FOUND");
			expect((await itemsOf(row.id))[0].description).toBe("Supermercado");
		});

		it("answers 404 PERIOD_NOT_FOUND for the month of another user only", async () => {
			const { authorization } = await createUserWithSession();
			const other = await setupRowWithItems([{ amount: 100 }]);

			const response = await patchItem(
				authorization,
				other.transaction.id,
				other.items[0].id,
				{ description: "Cambio" }
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
		});

		it("answers 404 PERIOD_NOT_FOUND when the month does not exist", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description: "Cambio" },
				YEAR,
				MONTH + 1
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
		});

		it("answers 404 TRANSACTION_ITEM_NOT_FOUND for an unknown item", async () => {
			const { authorization, transaction } = await setupRow();

			const response = await patchItem(
				authorization,
				transaction.id,
				UNKNOWN_ID,
				{ description: "Cambio" }
			);

			expectError(response, 404, "TRANSACTION_ITEM_NOT_FOUND");
		});

		it("answers 404 TRANSACTION_NOT_FOUND for an unknown row", async () => {
			const { authorization } = await setupRow();

			const response = await patchItem(
				authorization,
				UNKNOWN_ID,
				UNKNOWN_ID,
				{
					description: "Cambio"
				}
			);

			expectError(response, 404, "TRANSACTION_NOT_FOUND");
		});

		it("answers 404 TRANSACTION_NOT_FOUND when the ids of the row and the item are swapped", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);

			const response = await patchItem(
				authorization,
				items[0].id,
				transaction.id,
				{ description: "Cambio" }
			);

			expectError(response, 404, "TRANSACTION_NOT_FOUND");
			expect((await itemsOf(transaction.id))[0].description).toBe(
				"Supermercado"
			);
		});

		it.each(["period", "user", "section", "row"] as const)(
			"answers 404 TRANSACTION_ITEM_NOT_FOUND for the id of a %s as the item",
			async kind => {
				const {
					user,
					authorization,
					periodId,
					section,
					transaction,
					items
				} = await setupRowWithItems([{ amount: 100 }]);
				const ids = {
					period: periodId,
					user: user.id,
					section: section.id,
					row: transaction.id
				};

				const response = await patchItem(
					authorization,
					transaction.id,
					ids[kind],
					{ description: "Cambio" }
				);

				expectError(response, 404, "TRANSACTION_ITEM_NOT_FOUND");
				expect((await itemsOf(transaction.id))[0].id).toBe(items[0].id);
			}
		);

		it.each(NOT_UUIDS)("answers 400 for the item id %p", async id => {
			const { authorization, transaction } = await setupRow();

			const response = await patchItem(
				authorization,
				transaction.id,
				id,
				{
					description: "Cambio"
				}
			);

			expectError(response, 400, "BAD_REQUEST");
		});

		it.each(NOT_UUIDS)("answers 400 for the row id %p", async id => {
			const { authorization } = await setupRow();

			const response = await patchItem(authorization, id, UNKNOWN_ID, {
				description: "Cambio"
			});

			expectError(response, 400, "BAD_REQUEST");
		});

		it.each(INVALID_MONTHS)("answers 400 for the month %p", async month => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description: "Cambio" },
				YEAR,
				month
			);

			expectError(response, 400);
		});

		it.each(INVALID_YEARS)("answers 400 for the year %p", async year => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description: "Cambio" },
				year,
				MONTH
			);

			expectError(response, 400);
		});
	});
});

describe("PATCH /v1/periods/:year/:month/transactions/:id/items/:itemId with unexpected input", () => {
	describe("text as people write it", () => {
		it("stores SQL and HTML text literally", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description: "<script>alert(1)</script>" }
			);

			expect(
				(response.body as TransactionBody).items[0].description
			).toBe("<script>alert(1)</script>");
		});

		it("stores a description with ñ, emojis, other alphabets and a line break as it is", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);
			const description = "Ñandú 🏠 Привет\n日本語";

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description }
			);

			expect(
				(response.body as TransactionBody).items[0].description
			).toBe(description);
			expect((await itemsOf(transaction.id))[0].description).toBe(
				description
			);
		});

		it("answers 422 for a description that is only spaces, symbols or emojis", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);

			for (const description of ["   ", "!!!", "🏠🏠", "\n"]) {
				const response = await patchItem(
					authorization,
					transaction.id,
					items[0].id,
					{ description }
				);

				expectValidationError(response, ["description"]);
			}
			expect((await itemsOf(transaction.id))[0].description).toBe(
				"Supermercado"
			);
		});
	});

	describe("repeated and parallel requests", () => {
		it("accepts the same patch twice", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);

			const first = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ amount: 300 }
			);
			const second = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ amount: 300 }
			);

			expect(first.status).toBe(200);
			expect(second.status).toBe(200);
			expect(listedRow(second.body)).toEqual(listedRow(first.body));
			expect((await transactionById(transaction.id))?.amount).toBe(300);
		});

		it("keeps one of two parallel edits of the same item and the amount of the row in step", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }, { amount: 50 }]);

			const responses = await Promise.all([
				patchItem(authorization, transaction.id, items[0].id, {
					amount: 300
				}),
				patchItem(authorization, transaction.id, items[0].id, {
					amount: 700
				})
			]);

			expect(responses.map(({ status }) => status)).toEqual([200, 200]);
			expect([300, 700]).toContain(
				(await itemsOf(transaction.id))[0].amount
			);
			await expectAmountEqualsItems(transaction.id);
		});

		it("keeps the amount of the row equal to the sum when two different items are edited at once", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }, { amount: 200 }]);

			const responses = await Promise.all([
				patchItem(authorization, transaction.id, items[0].id, {
					amount: 1000
				}),
				patchItem(authorization, transaction.id, items[1].id, {
					amount: 2000
				})
			]);

			expect(responses.map(({ status }) => status)).toEqual([200, 200]);
			expect((await transactionById(transaction.id))?.amount).toBe(3000);
			await expectAmountEqualsItems(transaction.id);
		});

		it("never answers 500 when the item is deleted while it is being edited", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }, { amount: 200 }]);

			const [edited, deleted] = await Promise.all([
				patchItem(authorization, transaction.id, items[0].id, {
					amount: 999
				}),
				deleteItem(authorization, transaction.id, items[0].id)
			]);

			expect([200, 404]).toContain(edited.status);
			expect(deleted.status).toBe(204);
			expect(await itemsOf(transaction.id)).toHaveLength(1);
			expect((await transactionById(transaction.id))?.amount).toBe(200);
		});

		it("never answers 500 when the row is deleted while an item is being edited", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);

			const [edited, deleted] = await Promise.all([
				patchItem(authorization, transaction.id, items[0].id, {
					amount: 999
				}),
				deleteRow(authorization, transaction.id)
			]);

			expect([200, 404]).toContain(edited.status);
			expect(deleted.status).toBe(204);
			expect(await countOf(TransactionItem)).toBe(0);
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
				const { authorization, transaction, items } =
					await setupRowWithItems([storedItemSeed()]);

				const response = await patchItem(
					authorization,
					transaction.id,
					items[0].id,
					{ [field]: value }
				);

				expectValidationError(response, [field]);
				expect((await itemsOf(transaction.id))[0]).toMatchObject(
					storedItemSeed()
				);
			}
		);

		it.each(["shareType", "shareValue"])("accepts %s null", async field => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ [field]: null }
			);

			expect(response.status).toBe(200);
		});

		it("answers 400 for a JSON null body", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);

			const response = await api()
				.patch(itemPath(YEAR, MONTH, transaction.id, items[0].id))
				.set("Authorization", authorization)
				.set("Content-Type", "application/json")
				.send("null");

			expectError(response, 400, "BAD_REQUEST");
		});

		it("answers 422 for a JSON array and changes nothing", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([storedItemSeed()]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				[{ description: "Lista" }]
			);

			expectError(response, 422, "VALIDATION_FAILED");
			expect((await itemsOf(transaction.id))[0].description).toBe(
				"Supermercado"
			);
		});

		it("answers 413 for a body over the size limit and changes nothing", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([storedItemSeed()]);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description: "d".repeat(200_000) }
			);

			expectError(response, 413, "PAYLOAD_TOO_LARGE");
			expect((await itemsOf(transaction.id))[0].description).toBe(
				"Supermercado"
			);
		});
	});

	describe("manipulated urls and items deleted meanwhile", () => {
		it("answers 404 when editing an item that was just deleted", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }, { amount: 200 }]);
			await deleteItem(authorization, transaction.id, items[0].id);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description: "Zombi" }
			);

			expectError(response, 404, "TRANSACTION_ITEM_NOT_FOUND");
			expect(await itemsOf(transaction.id)).toHaveLength(1);
		});

		it("answers 404 when editing an item of a row that was just deleted", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);
			await deleteRow(authorization, transaction.id);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description: "Zombi" }
			);

			expectError(response, 404, "TRANSACTION_NOT_FOUND");
		});

		it("answers 404 for an item of a month another tab just deleted", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);
			await deletePeriod(authorization);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description: "Zombi" }
			);

			expectError(response, 404, "PERIOD_NOT_FOUND");
		});

		it("finds the row and the item by their ids in uppercase", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);

			const response = await patchItem(
				authorization,
				transaction.id.toUpperCase(),
				items[0].id.toUpperCase(),
				{ description: "Mayúsculas" }
			);

			expect(response.status).toBe(200);
			expect(
				(response.body as TransactionBody).items[0].description
			).toBe("Mayúsculas");
		});

		it.each(MALFORMED_IDS)("answers 400 for the item id %p", async id => {
			const { authorization, transaction } = await setupRow();

			const response = await patchItem(
				authorization,
				transaction.id,
				id,
				{
					description: "Nada"
				}
			);

			expectError(response, 400, "BAD_REQUEST");
		});

		it("ignores a transactionId or an itemId in the query string", async () => {
			const { authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);
			const other = await setupRowWithItems([{ amount: 100 }]);

			const response = await api()
				.patch(itemPath(YEAR, MONTH, transaction.id, items[0].id))
				.query({
					transactionId: other.transaction.id,
					itemId: other.items[0].id
				})
				.set("Authorization", authorization)
				.send({ description: "Cambio" });

			expect(response.status).toBe(200);
			expect((response.body as TransactionBody).id).toBe(transaction.id);
			expect((await itemsOf(other.transaction.id))[0].description).toBe(
				"Supermercado"
			);
		});
	});

	describe("sessions that changed meanwhile", () => {
		it("rejects the token of a user deactivated meanwhile and changes nothing", async () => {
			const { user, authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);
			await usersRepository().softDelete(user.id);

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description: "Cambio" }
			);

			expectError(response, 401, "UNAUTHORIZED");
			expect((await itemsOf(transaction.id))[0].description).toBe(
				"Supermercado"
			);
		});

		it("edits after the admin role is removed meanwhile", async () => {
			const { user, authorization, transaction, items } =
				await setupRowWithItems(
					[{ amount: 100 }],
					{},
					{},
					{ isAdmin: true }
				);
			await usersRepository().update(user.id, { isAdmin: false });

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description: "Cambio" }
			);

			expect(response.status).toBe(200);
		});

		it("edits with the same token after the password is reset meanwhile", async () => {
			const { user, authorization, transaction, items } =
				await setupRowWithItems([{ amount: 100 }]);
			await usersRepository().update(user.id, {
				password: "$2b$04$another-not-real-hash"
			});

			const response = await patchItem(
				authorization,
				transaction.id,
				items[0].id,
				{ description: "Cambio" }
			);

			expect(response.status).toBe(200);
		});
	});
});

describe("DELETE /v1/periods/:year/:month/transactions/:id/items/:itemId", () => {
	it("answers 204 with no body and removes the item", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 100 },
			{ amount: 200 }
		]);

		const response = await deleteItem(
			authorization,
			transaction.id,
			items[0].id
		);

		expect(response.status).toBe(204);
		expect(response.body).toEqual({});
		expect(response.text).toBe("");
		expect((await itemsOf(transaction.id)).map(({ id }) => id)).toEqual([
			items[1].id
		]);
	});

	it("recalculates the amount of the row with the items that are left", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 1000 },
			{ amount: -250 },
			{ amount: 500 }
		]);

		await deleteItem(authorization, transaction.id, items[0].id);

		expect((await transactionById(transaction.id))?.amount).toBe(250);
		const [row] = (await getTransactions(authorization))
			.body as TransactionBody[];
		expect(row.amount).toBe(250);
		expect(row.items).toHaveLength(2);
		await expectAmountEqualsItems(transaction.id);
	});

	it("answers 422 TRANSACTION_SHARE_OUT_OF_RANGE when the shares that are left pass the largest safe integer and keeps the item", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: MAX_AMOUNT },
			{ amount: -1 },
			{ amount: -MAX_AMOUNT, shareType: "fixed", shareValue: 0 },
			{ amount: 1 }
		]);

		const response = await deleteItem(
			authorization,
			transaction.id,
			items[1].id
		);

		expectError(response, 422, "TRANSACTION_SHARE_OUT_OF_RANGE");
		expect(await itemsOf(transaction.id)).toHaveLength(4);
		expect((await transactionById(transaction.id))?.amount).toBe(0);
	});

	it("updates myShare of the row with the items that are left", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 1000 },
			{ amount: 500, shareType: "percent", shareValue: 50 }
		]);

		await deleteItem(authorization, transaction.id, items[0].id);

		const [row] = (await getTransactions(authorization))
			.body as TransactionBody[];
		expect(row.myShare).toBe(250);
	});

	it("keeps the amount of the row when the last item is deleted", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 1000 },
			{ amount: 500 }
		]);

		await deleteItem(authorization, transaction.id, items[0].id);
		const last = await deleteItem(
			authorization,
			transaction.id,
			items[1].id
		);

		expect(last.status).toBe(204);
		expect(await itemsOf(transaction.id)).toHaveLength(0);
		expect((await transactionById(transaction.id))?.amount).toBe(500);
		const [row] = (await getTransactions(authorization))
			.body as TransactionBody[];
		expect(row).toMatchObject({ amount: 500, items: [], myShare: 500 });
	});

	it("keeps the amount of a row with a single item when that item is deleted", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: -1234 }
		]);

		await deleteItem(authorization, transaction.id, items[0].id);

		expect((await transactionById(transaction.id))?.amount).toBe(-1234);
	});

	it("lets the amount of the row be edited by hand again after the last item is deleted", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 1000 }
		]);
		await deleteItem(authorization, transaction.id, items[0].id);

		const response = await api()
			.patch(
				`/v1/periods/${YEAR}/${MONTH}/transactions/${transaction.id}`
			)
			.set("Authorization", authorization)
			.send({ amount: 4321 });

		expect(response.status).toBe(200);
		expect((response.body as TransactionBody).amount).toBe(4321);
		expect((await transactionById(transaction.id))?.amount).toBe(4321);
	});

	it("goes back to the sum of the items when a new item is added after the last was deleted", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 1000 }
		]);
		await deleteItem(authorization, transaction.id, items[0].id);

		const response = await postItem(
			authorization,
			transaction.id,
			validItem({ amount: 70 })
		);

		expect((response.body as TransactionBody).amount).toBe(70);
	});

	it("keeps the other items and the other rows untouched", async () => {
		const { authorization, section, transaction, items } =
			await setupRowWithItems([{ amount: 100 }, { amount: 200 }]);
		const sibling = await createTransaction(section.id, { amount: 777 });
		const siblingItem = await createTransactionItem(sibling.id, {
			amount: 777
		});

		await deleteItem(authorization, transaction.id, items[0].id);

		expect((await itemsOf(sibling.id)).map(({ id }) => id)).toEqual([
			siblingItem.id
		]);
		expect((await transactionById(sibling.id))?.amount).toBe(777);
		expect(await transactionById(transaction.id)).not.toBeNull();
	});

	it("answers 404 TRANSACTION_ITEM_NOT_FOUND for an item of another row of the user and keeps it", async () => {
		const { authorization, section, transaction } = await setupRow();
		const sibling = await createTransaction(section.id);
		const foreign = await createTransactionItem(sibling.id);

		const response = await deleteItem(
			authorization,
			transaction.id,
			foreign.id
		);

		expectError(response, 404, "TRANSACTION_ITEM_NOT_FOUND");
		expect(await itemsOf(sibling.id)).toHaveLength(1);
	});

	it("answers 404 TRANSACTION_ITEM_NOT_FOUND for an item of a row of another user reached through an own row", async () => {
		const { authorization, transaction } = await setupRow();
		const other = await setupRowWithItems([{ amount: 100 }]);

		const response = await deleteItem(
			authorization,
			transaction.id,
			other.items[0].id
		);

		expectError(response, 404, "TRANSACTION_ITEM_NOT_FOUND");
		expect(await itemsOf(other.transaction.id)).toHaveLength(1);
	});

	it("answers 404 TRANSACTION_NOT_FOUND for the row of another user in the same month and keeps its item", async () => {
		const { authorization } = await setupMonth();
		const other = await setupRowWithItems([{ amount: 100 }]);

		const response = await deleteItem(
			authorization,
			other.transaction.id,
			other.items[0].id
		);

		expectError(response, 404, "TRANSACTION_NOT_FOUND");
		expect(await itemsOf(other.transaction.id)).toHaveLength(1);
	});

	it("answers 404 TRANSACTION_NOT_FOUND to an admin for the row of another user", async () => {
		const { authorization } = await setupMonth({ isAdmin: true });
		const other = await setupRowWithItems([{ amount: 100 }]);

		const response = await deleteItem(
			authorization,
			other.transaction.id,
			other.items[0].id
		);

		expectError(response, 404, "TRANSACTION_NOT_FOUND");
		expect(await itemsOf(other.transaction.id)).toHaveLength(1);
	});

	it("answers 404 TRANSACTION_NOT_FOUND for a row of another month of the user", async () => {
		const { user, authorization } = await setupMonth();
		const otherPeriod = await createPeriod(user.id, YEAR, MONTH + 1);
		const row = await createTransaction(
			(await createSection(otherPeriod.id)).id
		);
		const item = await createTransactionItem(row.id);

		const response = await deleteItem(authorization, row.id, item.id);

		expectError(response, 404, "TRANSACTION_NOT_FOUND");
		expect(await itemsOf(row.id)).toHaveLength(1);
	});

	it("answers 404 PERIOD_NOT_FOUND for the month of another user only", async () => {
		const { authorization } = await createUserWithSession();
		const other = await setupRowWithItems([{ amount: 100 }]);

		const response = await deleteItem(
			authorization,
			other.transaction.id,
			other.items[0].id
		);

		expectError(response, 404, "PERIOD_NOT_FOUND");
		expect(await itemsOf(other.transaction.id)).toHaveLength(1);
	});

	it("answers 404 PERIOD_NOT_FOUND when the month does not exist", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 100 }
		]);

		const response = await deleteItem(
			authorization,
			transaction.id,
			items[0].id,
			YEAR,
			MONTH + 1
		);

		expectError(response, 404, "PERIOD_NOT_FOUND");
		expect(await itemsOf(transaction.id)).toHaveLength(1);
	});

	it("answers 404 TRANSACTION_ITEM_NOT_FOUND for an unknown item", async () => {
		const { authorization, transaction } = await setupRow();

		expectError(
			await deleteItem(authorization, transaction.id, UNKNOWN_ID),
			404,
			"TRANSACTION_ITEM_NOT_FOUND"
		);
	});

	it("answers 404 TRANSACTION_NOT_FOUND for an unknown row", async () => {
		const { authorization } = await setupRow();

		expectError(
			await deleteItem(authorization, UNKNOWN_ID, UNKNOWN_ID),
			404,
			"TRANSACTION_NOT_FOUND"
		);
	});

	it("answers 404 TRANSACTION_NOT_FOUND when the ids of the row and the item are swapped", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 100 }
		]);

		const response = await deleteItem(
			authorization,
			items[0].id,
			transaction.id
		);

		expectError(response, 404, "TRANSACTION_NOT_FOUND");
		expect(await itemsOf(transaction.id)).toHaveLength(1);
	});

	it.each(["period", "user", "section", "row"] as const)(
		"answers 404 TRANSACTION_ITEM_NOT_FOUND for the id of a %s as the item and deletes nothing",
		async kind => {
			const { user, authorization, periodId, section, transaction } =
				await setupRowWithItems([{ amount: 100 }]);
			const ids = {
				period: periodId,
				user: user.id,
				section: section.id,
				row: transaction.id
			};

			const response = await deleteItem(
				authorization,
				transaction.id,
				ids[kind]
			);

			expectError(response, 404, "TRANSACTION_ITEM_NOT_FOUND");
			expect(await itemsOf(transaction.id)).toHaveLength(1);
			expect(await transactionById(transaction.id)).not.toBeNull();
		}
	);

	it.each(NOT_UUIDS)("answers 400 for the item id %p", async id => {
		const { authorization, transaction } = await setupRowWithItems([
			{ amount: 100 }
		]);

		expectError(
			await deleteItem(authorization, transaction.id, id),
			400,
			"BAD_REQUEST"
		);
		expect(await itemsOf(transaction.id)).toHaveLength(1);
	});

	it.each(MALFORMED_IDS)("answers 400 for the item id %p", async id => {
		const { authorization, transaction } = await setupRowWithItems([
			{ amount: 100 }
		]);

		expectError(
			await deleteItem(authorization, transaction.id, id),
			400,
			"BAD_REQUEST"
		);
	});

	it.each(NOT_UUIDS)("answers 400 for the row id %p", async id => {
		const { authorization } = await setupRow();

		expectError(
			await deleteItem(authorization, id, UNKNOWN_ID),
			400,
			"BAD_REQUEST"
		);
	});

	it.each(INVALID_MONTHS)("answers 400 for the month %p", async month => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 100 }
		]);

		const response = await deleteItem(
			authorization,
			transaction.id,
			items[0].id,
			YEAR,
			month
		);

		expectError(response, 400);
		expect(await itemsOf(transaction.id)).toHaveLength(1);
	});

	it.each(INVALID_YEARS)("answers 400 for the year %p", async year => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 100 }
		]);

		const response = await deleteItem(
			authorization,
			transaction.id,
			items[0].id,
			year,
			MONTH
		);

		expectError(response, 400);
		expect(await itemsOf(transaction.id)).toHaveLength(1);
	});
});

describe("DELETE /v1/periods/:year/:month/transactions/:id/items/:itemId with unexpected input", () => {
	it("answers 404 when it is deleted twice and keeps the amount of the first deletion", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 100 },
			{ amount: 200 }
		]);

		const first = await deleteItem(
			authorization,
			transaction.id,
			items[0].id
		);
		const second = await deleteItem(
			authorization,
			transaction.id,
			items[0].id
		);

		expect(first.status).toBe(204);
		expectError(second, 404, "TRANSACTION_ITEM_NOT_FOUND");
		expect((await transactionById(transaction.id))?.amount).toBe(200);
	});

	it("answers 204 and 404 for two parallel deletes of the same item, never 500", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 100 },
			{ amount: 200 }
		]);

		const responses = await Promise.all([
			deleteItem(authorization, transaction.id, items[0].id),
			deleteItem(authorization, transaction.id, items[0].id)
		]);

		expect(responses.map(({ status }) => status).sort()).toEqual([
			204, 404
		]);
		expect((await transactionById(transaction.id))?.amount).toBe(200);
		await expectAmountEqualsItems(transaction.id);
	});

	it("keeps the amount in step when two different items are deleted at once", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 100 },
			{ amount: 200 },
			{ amount: 400 }
		]);

		const responses = await Promise.all([
			deleteItem(authorization, transaction.id, items[0].id),
			deleteItem(authorization, transaction.id, items[1].id)
		]);

		expect(responses.map(({ status }) => status)).toEqual([204, 204]);
		expect(await itemsOf(transaction.id)).toHaveLength(1);
		expect((await transactionById(transaction.id))?.amount).toBe(400);
	});

	it("ends with no items and one of the valid conserved amounts when the last two items are deleted at once", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 100 },
			{ amount: 200 }
		]);

		const responses = await Promise.all([
			deleteItem(authorization, transaction.id, items[0].id),
			deleteItem(authorization, transaction.id, items[1].id)
		]);

		expect(responses.map(({ status }) => status)).toEqual([204, 204]);
		expect(await itemsOf(transaction.id)).toHaveLength(0);
		expect([100, 200]).toContain(
			(await transactionById(transaction.id))?.amount
		);
	});

	it("deletes the item by its id in uppercase", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 100 }
		]);

		const response = await deleteItem(
			authorization,
			transaction.id.toUpperCase(),
			items[0].id.toUpperCase()
		);

		expect(response.status).toBe(204);
		expect(await itemsOf(transaction.id)).toHaveLength(0);
	});

	it("answers 404 for an item of a row that was just deleted", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 100 }
		]);
		await deleteRow(authorization, transaction.id);

		const response = await deleteItem(
			authorization,
			transaction.id,
			items[0].id
		);

		expectError(response, 404, "TRANSACTION_NOT_FOUND");
	});

	it("answers 404 for an item of a month another tab just deleted", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 100 }
		]);
		await deletePeriod(authorization);

		const response = await deleteItem(
			authorization,
			transaction.id,
			items[0].id
		);

		expectError(response, 404, "PERIOD_NOT_FOUND");
	});

	it("never answers 500 when the row is deleted while one of its items is being deleted", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 100 },
			{ amount: 200 }
		]);

		const [item, row] = await Promise.all([
			deleteItem(authorization, transaction.id, items[0].id),
			deleteRow(authorization, transaction.id)
		]);

		expect([204, 404]).toContain(item.status);
		expect(row.status).toBe(204);
		expect(await countOf(TransactionItem)).toBe(0);
	});

	it("ignores a JSON body sent with the request", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 100 }
		]);

		const response = await api()
			.delete(itemPath(YEAR, MONTH, transaction.id, items[0].id))
			.set("Authorization", authorization)
			.send({ force: true });

		expect(response.status).toBe(204);
		expect(await itemsOf(transaction.id)).toHaveLength(0);
	});

	it("answers 415 for a plain text body and keeps the item", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 100 }
		]);

		const response = await api()
			.delete(itemPath(YEAR, MONTH, transaction.id, items[0].id))
			.set("Authorization", authorization)
			.set("Content-Type", "text/plain")
			.send("borrar");

		expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
		expect(await itemsOf(transaction.id)).toHaveLength(1);
	});

	it("ignores a transactionId in the query string and does not delete the item of another row", async () => {
		const { authorization, transaction, items } = await setupRowWithItems([
			{ amount: 100 }
		]);
		const other = await setupRowWithItems([{ amount: 100 }]);

		const response = await api()
			.delete(itemPath(YEAR, MONTH, transaction.id, other.items[0].id))
			.query({ transactionId: other.transaction.id })
			.set("Authorization", authorization);

		expectError(response, 404, "TRANSACTION_ITEM_NOT_FOUND");
		expect(await itemsOf(other.transaction.id)).toHaveLength(1);
		expect(await itemsOf(transaction.id)).toHaveLength(items.length);
	});

	it("rejects the token of a user deactivated meanwhile and keeps the item", async () => {
		const { user, authorization, transaction, items } =
			await setupRowWithItems([{ amount: 100 }]);
		await usersRepository().softDelete(user.id);

		const response = await deleteItem(
			authorization,
			transaction.id,
			items[0].id
		);

		expectError(response, 401, "UNAUTHORIZED");
		expect(await itemsOf(transaction.id)).toHaveLength(1);
	});

	it("deletes after the admin role is removed meanwhile", async () => {
		const { user, authorization, transaction, items } =
			await setupRowWithItems(
				[{ amount: 100 }],
				{},
				{},
				{ isAdmin: true }
			);
		await usersRepository().update(user.id, { isAdmin: false });

		const response = await deleteItem(
			authorization,
			transaction.id,
			items[0].id
		);

		expect(response.status).toBe(204);
	});

	it("deletes with the same token after the password is reset meanwhile", async () => {
		const { user, authorization, transaction, items } =
			await setupRowWithItems([{ amount: 100 }]);
		await usersRepository().update(user.id, {
			password: "$2b$04$another-not-real-hash"
		});

		const response = await deleteItem(
			authorization,
			transaction.id,
			items[0].id
		);

		expect(response.status).toBe(204);
	});
});

describe("items of an erratic user", () => {
	describe("a long seeded sequence", () => {
		it.each(ERRATIC_SEEDS)(
			"keeps every invariant after each of the actions of the seed %p, one at a time",
			async seed => {
				const month = await createErraticMonth();

				await playSequence(month, seed, SEQUENCE_STEPS, ITEM_WEIGHTS);

				await expectStoredInvariants();
			}
		);

		it.each(ERRATIC_SEEDS)(
			"keeps every invariant when the actions of the seed %p arrive as double clicks, triple clicks and several tabs at once",
			async seed => {
				const month = await createErraticMonth();

				await playInBursts(month, seed, BURSTS, ITEM_WEIGHTS);

				await expectStoredInvariants();
			}
		);
	});

	describe("regrets", () => {
		it("keeps the sum when the only item is added and deleted right away, and lets the old amount be written back by hand", async () => {
			const month = await createErraticMonth();
			const row = await postRow(month.authorization, {
				sectionId: month.sections[0].id,
				description: "Arriendo",
				amount: 950_000
			});
			const rowId = idOf(row);

			const added = await postItem(
				month.authorization,
				rowId,
				validItem()
			);
			const deleted = await deleteItem(
				month.authorization,
				rowId,
				(added.body as TransactionBody).items[0].id
			);
			const afterDelete = await expectMonthInvariants(month);
			const restored = await patchRow(month.authorization, rowId, {
				amount: 950_000
			});
			const afterRestore = await expectMonthInvariants(month);

			expect(added.status).toBe(201);
			expect(added.body).toMatchObject({ amount: 45_990 });
			expect(deleted.status).toBe(204);
			expect(afterDelete).toEqual([
				{
					...(listedRow(row.body) as TransactionBody),
					amount: 45_990,
					myShare: 22_995
				}
			]);
			expect(restored.status).toBe(200);
			expect(listedRow(restored.body)).toEqual(listedRow(row.body));
			expect(afterRestore).toEqual([listedRow(row.body)]);
		});

		it("goes back to the previous sum when an item is added and deleted right away, also after a double click", async () => {
			const month = await createErraticMonth();
			const row = await postRow(month.authorization, {
				sectionId: month.sections[0].id,
				description: "Compras",
				amount: 0
			});
			const rowId = idOf(row);
			const original = await postItem(
				month.authorization,
				rowId,
				validItem({ amount: 1000 })
			);
			const originalIds = new Set(
				(original.body as TransactionBody).items.map(({ id }) => id)
			);

			const added = await postItem(
				month.authorization,
				rowId,
				validItem({ amount: 500 })
			);
			const deleted = await deleteItem(
				month.authorization,
				rowId,
				newItemIdsOf(added, originalIds)[0]
			);
			const doubleClick = await Promise.all([
				postItem(
					month.authorization,
					rowId,
					validItem({ amount: 700 })
				),
				postItem(month.authorization, rowId, validItem({ amount: 700 }))
			]);
			const listed = await expectMonthInvariants(month);
			const duplicatedIds = listed[0].items
				.map(({ id }) => id)
				.filter(id => !originalIds.has(id));
			const deletedBoth = await Promise.all(
				duplicatedIds.map(itemId =>
					deleteItem(month.authorization, rowId, itemId)
				)
			);
			const rows = await expectMonthInvariants(month);

			expect(original.status).toBe(201);
			expect(added.body).toMatchObject({ amount: 1500 });
			expect(deleted.status).toBe(204);
			expect(doubleClick.map(({ status }) => status)).toEqual([201, 201]);
			expect(listed[0]).toMatchObject({ amount: 2400 });
			expect(duplicatedIds).toHaveLength(2);
			expect(deletedBoth.map(({ status }) => status)).toEqual([204, 204]);
			expect(rows).toEqual([listedRow(original.body)]);
		});

		it("gives the same amount and myShare with a new id when a deleted item is added again with the same data", async () => {
			const month = await createErraticMonth();
			const row = await postRow(month.authorization, {
				sectionId: month.sections[0].id,
				description: "Compras",
				amount: 0
			});
			const rowId = idOf(row);
			const body = validItem({
				amount: 33_333,
				shareType: "percent",
				shareValue: 25
			});

			const first = await postItem(month.authorization, rowId, body);
			const firstItem = (first.body as TransactionBody).items[0];
			const deleted = await deleteItem(
				month.authorization,
				rowId,
				firstItem.id
			);
			const again = await postItem(month.authorization, rowId, body);
			const againItem = (again.body as TransactionBody).items[0];
			const staleEdit = await patchItem(
				month.authorization,
				rowId,
				firstItem.id,
				{ amount: 1 }
			);
			const rows = await expectMonthInvariants(month);

			expect(first.status).toBe(201);
			expect(first.body).toMatchObject({ amount: 33_333, myShare: 8333 });
			expect(deleted.status).toBe(204);
			expect(again.status).toBe(201);
			expect(againItem.id).not.toBe(firstItem.id);
			expect({ ...againItem, id: firstItem.id }).toEqual(firstItem);
			expect({
				...(again.body as TransactionBody),
				items: [firstItem]
			}).toEqual(first.body);
			expectError(staleEdit, 404, "TRANSACTION_ITEM_NOT_FOUND");
			expect(rows).toEqual([listedRow(again.body)]);
		});

		it("returns to the original row when an item patch is undone with another patch", async () => {
			const month = await createErraticMonth();
			const row = await postRow(month.authorization, {
				sectionId: month.sections[0].id,
				description: "Compras",
				amount: 0
			});
			const rowId = idOf(row);
			const created = await postItem(
				month.authorization,
				rowId,
				validItem({
					amount: 10_001,
					shareType: "percent",
					shareValue: 50
				})
			);
			const itemId = (created.body as TransactionBody).items[0].id;

			const changed = await patchItem(
				month.authorization,
				rowId,
				itemId,
				{
					description: "Farmacia",
					amount: -7,
					date: "2026-10-01",
					shareType: "fixed",
					shareValue: 3
				}
			);
			const undone = await patchItem(month.authorization, rowId, itemId, {
				description: "Supermercado",
				amount: 10_001,
				date: "2026-09-03",
				shareType: "percent",
				shareValue: 50
			});
			const rows = await expectMonthInvariants(month);

			expect(created.body).toMatchObject({
				amount: 10_001,
				myShare: 5001
			});
			expect(changed.status).toBe(200);
			expect(changed.body).toMatchObject({ amount: -7, myShare: -3 });
			expect(undone.status).toBe(200);
			expect(listedRow(undone.body)).toEqual(listedRow(created.body));
			expect(rows).toEqual([listedRow(created.body)]);
		});

		it("keeps the myShare of a row with items when it is moved to a section with another share and moved back", async () => {
			const month = await createErraticMonth();
			const [half, fixed] = month.sections;
			const row = await postRow(month.authorization, {
				sectionId: half.id,
				description: "Compras",
				amount: 0
			});
			const rowId = idOf(row);
			const created = await postItem(
				month.authorization,
				rowId,
				validItem({ amount: 45_001 })
			);

			const moved = await patchRow(month.authorization, rowId, {
				sectionId: fixed.id
			});
			const movedBack = await patchRow(month.authorization, rowId, {
				sectionId: half.id
			});
			const rows = await expectMonthInvariants(month);

			expect(created.body).toMatchObject({
				amount: 45_001,
				myShare: 45_001
			});
			expect(moved.status).toBe(200);
			expect(listedRow(moved.body)).toEqual({
				...(created.body as TransactionBody),
				sectionId: fixed.id
			});
			expect(movedBack.status).toBe(200);
			expect(listedRow(movedBack.body)).toEqual(listedRow(created.body));
			expect(rows).toEqual([listedRow(created.body)]);
		});

		it("never answers 500 and leaves no orphans when the month is deleted while other tabs add, edit and delete items", async () => {
			const month = await createErraticMonth();
			const rowIds: string[] = [];
			const itemIds: string[] = [];
			for (const [index, section] of month.sections.entries()) {
				const row = await postRow(month.authorization, {
					sectionId: section.id,
					description: `Compras ${index}`,
					amount: 0
				});
				const withItem = await postItem(
					month.authorization,
					idOf(row),
					validItem({ amount: 1000 * (index + 1) })
				);
				rowIds.push(idOf(row));
				itemIds.push((withItem.body as TransactionBody).items[0].id);
			}

			const [deleted, ...others] = await Promise.all([
				deletePeriodOverHttp(month.authorization),
				...rowIds.flatMap((rowId, index) => [
					postItem(
						month.authorization,
						rowId,
						validItem({ amount: 300 })
					),
					postItem(
						month.authorization,
						rowId,
						validItem({ amount: -200 })
					),
					patchItem(month.authorization, rowId, itemIds[index], {
						amount: 5,
						shareType: "percent",
						shareValue: 50
					}),
					index % 2 === 0
						? deleteItem(month.authorization, rowId, itemIds[index])
						: patchItem(
								month.authorization,
								rowId,
								itemIds[index],
								{
									date: "2026-08-31"
								}
							)
				])
			]);
			const afterDelete = await getTransactions(month.authorization);

			expect(deleted.status).toBe(204);
			for (const response of others)
				expect(MONTH_DELETED_MEANWHILE_OUTCOMES).toContain(
					outcomeOf(response)
				);
			expectError(afterDelete, 404, "PERIOD_NOT_FOUND");
			expect(await storedRowsOfPeriod(month.periodId)).toEqual([]);
			expect(await storedItemsOfPeriod(month.periodId)).toEqual([]);
			expect(await countOf(Transaction)).toBe(0);
			expect(await countOf(TransactionItem)).toBe(0);
			await expectStoredInvariants();
		});
	});

	describe("values people paste", () => {
		it.each(PASTED_AMOUNTS)(
			"answers 201 or 422 to an item amount pasted as %s, never 500",
			async (_label, rawAmount, expected) => {
				const month = await createErraticMonth();
				const row = await postRow(month.authorization, {
					sectionId: month.sections[0].id,
					description: "Compras",
					amount: 777
				});

				const response = await api()
					.post(itemsPath(YEAR, MONTH, idOf(row)))
					.set("Authorization", month.authorization)
					.set("Content-Type", "application/json")
					.send(
						`{"description":"Supermercado","date":"2026-09-03","shareType":"percent","shareValue":50,"amount":${rawAmount}}`
					);

				if (expected === null) {
					expectValidationError(response, ["amount"]);
					expect(await countOf(TransactionItem)).toBe(0);
					expect((await transactionById(idOf(row)))?.amount).toBe(
						777
					);
					return;
				}
				expect(response.status).toBe(201);
				expect(response.body).toMatchObject({
					amount: expected,
					myShare: shareOf(expected, "percent", 50),
					items: [{ amount: expected }]
				});
				expect((await transactionById(idOf(row)))?.amount).toBe(
					expected
				);
			}
		);

		it.each(PASTED_DATES)(
			"answers 422 to a date pasted as %s and saves nothing",
			async (_label, date) => {
				const { authorization, transaction } = await setupRow();

				const response = await postItem(
					authorization,
					transaction.id,
					validItem({ date })
				);

				expectValidationError(response, ["date"]);
				expect(await countOf(TransactionItem)).toBe(0);
			}
		);

		it.each(PASTED_DATES)(
			"answers 422 to a date edited as %s and keeps the old date",
			async (_label, date) => {
				const { authorization, transaction, items } =
					await setupRowWithItems([storedItemSeed()]);

				const response = await patchItem(
					authorization,
					transaction.id,
					items[0].id,
					{ date }
				);

				expectValidationError(response, ["date"]);
				expect((await itemsOf(transaction.id))[0].date).toBe(
					"2026-09-03"
				);
			}
		);

		it.each(PASTED_DESCRIPTIONS)(
			"answers 201 or 422 to an item description pasted as %s, never 500",
			async (_label, description, expected) => {
				const { authorization, transaction } = await setupRow();

				const response = await postItem(
					authorization,
					transaction.id,
					validItem({ description })
				);

				if (expected === null) {
					expectValidationError(response, ["description"]);
					expect(await countOf(TransactionItem)).toBe(0);
					return;
				}
				expect(response.status).toBe(201);
				expect(
					(response.body as TransactionBody).items[0].description
				).toBe(expected);
				expect((await itemsOf(transaction.id))[0].description).toBe(
					expected
				);
			}
		);
	});

	describe("a session that goes away in the middle of the work", () => {
		afterEach(() => {
			jest.restoreAllMocks();
		});

		it("answers 401 when the access token of the login expires between creating the row and adding items, and goes on after a refresh", async () => {
			const session = await startJourney();
			const row = await createRowOverHttp(session.authorization);

			expireAccessTokens();
			const expired = await postItem(
				session.authorization,
				idOf(row),
				validItem()
			);
			const refreshed = await refreshOverHttp(session.refreshToken);
			const afterExpired = await monthRows(refreshed.authorization);
			const added = await postItem(
				refreshed.authorization,
				idOf(row),
				validItem()
			);
			const afterAdded = await monthRows(refreshed.authorization);

			expect(row.status).toBe(201);
			expectError(expired, 401, "UNAUTHORIZED");
			expect(afterExpired).toEqual([listedRow(row.body)]);
			expect(added.status).toBe(201);
			expect(added.body).toMatchObject({
				amount: 45_990,
				items: [{ amount: 45_990 }]
			});
			expect(afterAdded).toEqual([listedRow(added.body)]);
		});

		it("answers 401 when an admin deactivates the user between creating the row and adding items, and the same token goes on once reactivated", async () => {
			const session = await startJourney();
			const admin = await startJourney(JOURNEY_ADMIN_EMAIL, {
				isAdmin: true
			});
			const row = await createRowOverHttp(session.authorization);

			const deactivated = await setActiveOverHttp(
				admin.authorization,
				session.userId,
				false
			);
			const refused = await postItem(
				session.authorization,
				idOf(row),
				validItem()
			);
			const refusedRefresh = await api()
				.post("/v1/auth/refresh")
				.set("Cookie", `refresh_token=${session.refreshToken}`);
			const itemsWhileDeactivated = await countOf(TransactionItem);
			const reactivated = await setActiveOverHttp(
				admin.authorization,
				session.userId,
				true
			);
			const added = await postItem(
				session.authorization,
				idOf(row),
				validItem()
			);
			const afterAdded = await monthRows(session.authorization);

			expect(deactivated.status).toBe(204);
			expectError(refused, 401, "UNAUTHORIZED");
			expectError(refusedRefresh, 401, "INVALID_REFRESH_TOKEN");
			expect(itemsWhileDeactivated).toBe(0);
			expect(reactivated.status).toBe(204);
			expect(added.status).toBe(201);
			expect(afterAdded).toEqual([listedRow(added.body)]);
		});
	});
});

function storedItemSeed() {
	return {
		description: "Supermercado",
		amount: 1000,
		date: "2026-09-03",
		shareType: "percent" as const,
		shareValue: 40
	};
}

async function setupMonth(
	overrides: Partial<User> = {}
): Promise<{ user: User; authorization: string; periodId: string }> {
	const { user, authorization } = await createUserWithSession(overrides);
	const period = await createPeriod(user.id, YEAR, MONTH);

	return { user, authorization, periodId: period.id };
}

async function setupRow(
	transactionOverrides: DeepPartial<Transaction> = {},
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
	const transaction = await createTransaction(
		section.id,
		Object.assign(
			{ description: "Arriendo", amount: 950_000 },
			transactionOverrides
		)
	);

	return { ...context, section, transaction };
}

async function setupRowWithItems(
	itemSeeds: DeepPartial<TransactionItem>[],
	transactionOverrides: DeepPartial<Transaction> = {},
	sectionOverrides: DeepPartial<Section> = {},
	userOverrides: Partial<User> = {}
) {
	const total = itemSeeds.reduce((sum, { amount }) => sum + (amount ?? 0), 0);
	const context = await setupRow(
		Object.assign(
			{ description: "Compras", amount: total },
			transactionOverrides
		),
		sectionOverrides,
		userOverrides
	);
	const items: TransactionItem[] = [];
	for (const [index, seed] of itemSeeds.entries())
		items.push(
			await createTransactionItem(
				context.transaction.id,
				Object.assign({ date: `2026-09-0${index + 1}` }, seed)
			)
		);

	return { ...context, items };
}

async function expectAmountEqualsItems(transactionId: string): Promise<void> {
	const items = await itemsOf(transactionId);
	const stored = await transactionById(transactionId);

	expect(stored?.amount).toBe(
		items.reduce((sum, { amount }) => sum + amount, 0)
	);
}

async function deleteRow(authorization: string, transactionId: string) {
	return await api()
		.delete(`/v1/periods/${YEAR}/${MONTH}/transactions/${transactionId}`)
		.set("Authorization", authorization);
}

async function deletePeriod(authorization: string): Promise<void> {
	await api()
		.delete(`/v1/periods/${YEAR}/${MONTH}`)
		.set("Authorization", authorization)
		.expect(204);
}

async function countOf(entity: new () => object): Promise<number> {
	return await testApp().get(DataSource).getRepository(entity).count();
}

async function postRow(authorization: string, body: Record<string, unknown>) {
	return await api()
		.post(`/v1/periods/${YEAR}/${MONTH}/transactions`)
		.set("Authorization", authorization)
		.send(body);
}

async function patchRow(
	authorization: string,
	transactionId: string,
	body: Record<string, unknown>
) {
	return await api()
		.patch(`/v1/periods/${YEAR}/${MONTH}/transactions/${transactionId}`)
		.set("Authorization", authorization)
		.send(body);
}

async function deletePeriodOverHttp(authorization: string) {
	return await api()
		.delete(`/v1/periods/${YEAR}/${MONTH}`)
		.set("Authorization", authorization);
}

async function monthRows(authorization: string): Promise<TransactionBody[]> {
	const response = await getTransactions(authorization);
	expect(response.status).toBe(200);

	return response.body as TransactionBody[];
}

async function createRowOverHttp(authorization: string) {
	const month = await postMonth(authorization, YEAR, MONTH);
	const section = await postSection(authorization, YEAR, MONTH, {
		name: "Hogar",
		type: "expense",
		shareType: "percent",
		shareValue: 50
	});
	expect([month.status, section.status]).toEqual([201, 201]);

	return await postRow(authorization, {
		sectionId: idOf(section),
		description: "Supermercado",
		amount: 100_000
	});
}

function newItemIdsOf(response: Response, knownIds: Set<string>): string[] {
	return (response.body as TransactionBody).items
		.map(({ id }) => id)
		.filter(id => !knownIds.has(id));
}
