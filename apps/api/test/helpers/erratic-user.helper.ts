import type { Response } from "supertest";
import { DataSource } from "typeorm";

import { api, testApp } from "./app.helper";
import { createUserWithSession } from "./auth.helper";
import { createPeriod, createSection } from "./factories.helper";
import { expectError } from "./http.helper";

export type ShareType = "percent" | "fixed";

export interface Share {
	shareType: ShareType | null;
	shareValue: number | null;
}

export interface SectionShare {
	id: string;
	shareType: ShareType;
	shareValue: number;
}

export interface ItemState extends Share {
	id: string;
	description: string;
	amount: number;
	date: string;
}

export interface RowState extends Share {
	id: string;
	sectionId: string;
	description: string;
	amount: number;
	paid: boolean;
	paidAt: string | null;
	sortOrder: number;
	items: ItemState[];
}

export interface ItemResponseBody extends ItemState {
	myShare: number;
}

export interface RowResponseBody extends Omit<RowState, "items"> {
	myShare: number;
	notes: string | null;
	series: unknown;
	installment: unknown;
	contactId: string | null;
	splitContactId: string | null;
	debtor: unknown;
	items: ItemResponseBody[];
}

export interface ErraticMonth {
	userId: string;
	authorization: string;
	year: number;
	month: number;
	periodId: string;
	sections: SectionShare[];
	foreignSectionId: string;
}

export type ActionKind =
	| "createRow"
	| "patchRow"
	| "deleteRow"
	| "createItem"
	| "patchItem"
	| "deleteItem";

export type ActionWeights = Record<ActionKind, number>;

type Body = Record<string, unknown>;

export type ErraticAction =
	| { kind: "createRow"; body: Body }
	| { kind: "patchRow"; rowId: string; body: Body }
	| { kind: "deleteRow"; rowId: string }
	| { kind: "createItem"; rowId: string; body: Body }
	| { kind: "patchItem"; rowId: string; itemId: string; body: Body }
	| { kind: "deleteItem"; rowId: string; itemId: string };

export interface SeededRandom {
	float(): number;
	int(min: number, max: number): number;
	pick<T>(values: readonly T[]): T;
	chance(probability: number): boolean;
}

interface GoneItem {
	rowId: string;
	itemId: string;
}

interface MonthModel {
	rows: RowState[];
	goneRowIds: string[];
	goneItems: GoneItem[];
	labelOrder: Map<string, number>;
	nextLabel: number;
}

interface Expectation {
	outcomes: string[];
	apply?: (response: Response) => RowState | undefined;
}

interface StoredRow {
	id: string;
	sectionId: string;
	amount: number;
	paid: boolean;
	paidAt: Date | null;
}

interface StoredItem {
	id: string;
	transactionId: string;
	amount: number;
}

const ERRATIC_YEAR = 2026;
const ERRATIC_MONTH = 9;
const PERCENT_BASE = 100n;
const MAX_PERCENT = 100;
const CLOCK_TOLERANCE_MS = 10_000;
const AMOUNT_LIMIT = 250_000;
const SMALL_AMOUNT_LIMIT = 9;
const FIXED_SHARE_LIMIT = 150_000;
const STALE_TARGET_PROBABILITY = 0.1;
const INVALID_SHARE_PROBABILITY = 0.1;
const SHARE_TYPES: readonly ShareType[] = ["percent", "fixed"];
const EMPTY_SHARE: Share = { shareType: null, shareValue: null };
const DESCRIPTIONS = [
	"Arriendo",
	"  Supermercado Líder ",
	"Pan amasado 🍞",
	"Gas licuado",
	"Ñoquis del 29",
	"Uber 🚕 al aeropuerto",
	"Cuota 3/12",
	"Luz y agua"
];
const ITEM_DATES = [
	"2026-09-01",
	"2026-09-15",
	"2026-09-30",
	"2026-08-31",
	"2026-10-02",
	"2025-12-31",
	"2028-02-29"
];
const ROW_PATCH_KINDS = [
	"rename",
	"amount",
	"share",
	"invalidShare",
	"paid",
	"move",
	"moveAway",
	"mixed"
] as const;
const ITEM_PATCH_KINDS = [
	"rename",
	"amount",
	"share",
	"invalidShare",
	"date"
] as const;
const ACTION_KINDS: readonly ActionKind[] = [
	"createRow",
	"patchRow",
	"deleteRow",
	"createItem",
	"patchItem",
	"deleteItem"
];
const ROW_NOT_FOUND = "404 TRANSACTION_NOT_FOUND";
const ITEM_NOT_FOUND = "404 TRANSACTION_ITEM_NOT_FOUND";
const SECTION_NOT_FOUND = "404 SECTION_NOT_FOUND";
const AMOUNT_FROM_ITEMS = "409 TRANSACTION_AMOUNT_FROM_ITEMS";
const INVALID_SHARE = "422 INVALID_SHARE";

const FAMILY = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}";
const FLAG = "\u{1F1E8}\u{1F1F1}";

export const PASTED_AMOUNTS: [string, string, number | null][] = [
	["a thousand with a dot as separator", '"1.000"', null],
	["a thousand with a comma as separator", '"1,000"', null],
	["a thousand with a currency sign", '"$1.000"', null],
	["a negative numeric string", '"-25000"', null],
	["a numeric string with a trailing space", '"1000 "', null],
	["a decimal with a dot as a string", '"10.5"', null],
	["a decimal with a comma as a string", '"10,5"', null],
	["a decimal number", "10.5", null],
	["a fraction in scientific notation", "1e-3", null],
	["scientific notation", "1e3", 1000],
	["scientific notation in capitals", "1E3", 1000],
	["negative zero", "-0", 0],
	["an integer written with a decimal zero", "1000.0", 1000]
];

export const PASTED_DESCRIPTIONS: [string, string, string | null][] = [
	["only composed emojis", `${FAMILY}${FLAG}`, null],
	["only no-break spaces", "\u00A0\u00A0", null],
	["only zero-width spaces", "\u200B\u200B", null],
	["only a right-to-left mark", "\u200F", null],
	["only a byte order mark", "\uFEFF", null],
	["a word between no-break spaces", "\u00A0Arriendo\u00A0", "Arriendo"],
	[
		"a word followed by a zero-width space",
		"Arriendo\u200B",
		"Arriendo\u200B"
	],
	["Arabic text", "إيجار الشقة", "إيجار الشقة"],
	[
		"Hebrew text after a right-to-left mark",
		"\u200Fשכר דירה",
		"\u200Fשכר דירה"
	],
	[
		"200 characters ending in family emojis",
		`Casa${FAMILY.repeat(28)}`,
		`Casa${FAMILY.repeat(28)}`
	],
	[
		"200 characters ending in flags",
		`Casa${FLAG.repeat(98)}`,
		`Casa${FLAG.repeat(98)}`
	],
	[
		"201 characters ending in family emojis",
		`Casas${FAMILY.repeat(28)}`,
		null
	],
	["201 characters ending in flags", `Casas${FLAG.repeat(98)}`, null]
];

export function shareOf(
	amount: number,
	shareType: ShareType,
	shareValue: number
): number {
	const signedAmount = BigInt(amount);
	const sign = signedAmount < 0n ? -1n : 1n;
	const magnitude = signedAmount * sign;
	if (shareType === "fixed") {
		const value = BigInt(shareValue);
		return Number(sign * (value < magnitude ? value : magnitude));
	}

	const product = magnitude * BigInt(shareValue);
	const quotient = product / PERCENT_BASE;
	const roundsUp = (product % PERCENT_BASE) * 2n >= PERCENT_BASE;

	return Number(sign * (roundsUp ? quotient + 1n : quotient));
}

export function itemShareOf(item: Share & { amount: number }): number {
	if (item.shareType === null || item.shareValue === null) return item.amount;

	return shareOf(item.amount, item.shareType, item.shareValue);
}

export function rowShareOf(
	row: Share & { amount: number; items: (Share & { amount: number })[] },
	section: SectionShare
): number {
	if (row.items.length > 0)
		return Number(
			row.items.reduce(
				(total, item) => total + BigInt(itemShareOf(item)),
				0n
			)
		);
	if (row.shareType === null || row.shareValue === null)
		return shareOf(row.amount, section.shareType, section.shareValue);

	return shareOf(row.amount, row.shareType, row.shareValue);
}

export function seededRandom(seed: number): SeededRandom {
	let state = seed >>> 0;
	const float = (): number => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = Math.imul(state ^ (state >>> 15), state | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
	};

	return {
		float,
		int: (min, max) => min + Math.floor(float() * (max - min + 1)),
		pick: values => values[Math.floor(float() * values.length)],
		chance: probability => float() < probability
	};
}

export async function createErraticMonth(): Promise<ErraticMonth> {
	const { user, authorization } = await createUserWithSession();
	const period = await createPeriod(user.id, ERRATIC_YEAR, ERRATIC_MONTH);
	const shares: [ShareType, number][] = [
		["percent", 50],
		["fixed", 30_000],
		["percent", 100],
		["percent", 33]
	];
	const sections: SectionShare[] = [];
	for (const [index, [shareType, shareValue]] of shares.entries()) {
		const section = await createSection(period.id, {
			code: `erratic-${index}`,
			name: `Erratic ${index}`,
			shareType,
			shareValue
		});
		sections.push({ id: section.id, shareType, shareValue });
	}
	const anotherPeriod = await createPeriod(
		user.id,
		ERRATIC_YEAR,
		ERRATIC_MONTH + 1
	);
	const foreignSection = await createSection(anotherPeriod.id);

	return {
		userId: user.id,
		authorization,
		year: ERRATIC_YEAR,
		month: ERRATIC_MONTH,
		periodId: period.id,
		sections,
		foreignSectionId: foreignSection.id
	};
}

export async function playSequence(
	month: ErraticMonth,
	seed: number,
	steps: number,
	weights: ActionWeights
): Promise<RowState[]> {
	const random = seededRandom(seed);
	const model = emptyModel();

	for (let step = 1; step <= steps; step++) {
		const action = nextAction(random, model, month, weights);
		await atStep(`step ${step}: ${JSON.stringify(action)}`, async () => {
			const expectation = expectationFor(model, month, action);
			const response = await send(month, action);
			const outcome = outcomeOf(response);
			expect(expectation.outcomes).toContain(outcome);
			if (response.status >= 400)
				expectError(response, response.status, codeOf(response));
			const row = response.status < 300 && expectation.apply?.(response);
			if (row)
				expect(listedRow(response.body)).toEqual(
					expectedRowBody(row, month.sections)
				);
			if (
				row &&
				(action.kind === "createRow" || action.kind === "patchRow")
			)
				expect(response.body).toMatchObject({ propagation: null });

			const rows = await expectMonthInvariants(month);
			expect(rows).toEqual(
				inListingOrder(model.rows).map(state =>
					expectedRowBody(state, month.sections)
				)
			);
		});
	}

	return model.rows;
}

export async function playInBursts(
	month: ErraticMonth,
	seed: number,
	bursts: number,
	weights: ActionWeights
): Promise<RowResponseBody[]> {
	const random = seededRandom(seed);
	const model = emptyModel();
	let rows: RowResponseBody[] = [];

	for (let burst = 1; burst <= bursts; burst++) {
		const actions = burstOf(random, model, month, weights);
		await atStep(`burst ${burst}: ${JSON.stringify(actions)}`, async () => {
			const responses = await Promise.all(
				actions.map(action => send(month, action))
			);
			for (const [index, response] of responses.entries()) {
				expect(raceOutcomes(actions[index], month)).toContain(
					outcomeOf(response)
				);
				if (response.status === 200 || response.status === 201)
					expectSelfConsistentRow(
						response.body as RowResponseBody,
						month.sections
					);
			}

			rows = await expectMonthInvariants(month);
			resync(model, rows);
		});
	}

	return rows;
}

export async function expectMonthInvariants(
	month: Pick<
		ErraticMonth,
		"authorization" | "year" | "month" | "periodId"
	> & {
		sections: SectionShare[];
	}
): Promise<RowResponseBody[]> {
	const response = await api()
		.get(`/v1/periods/${month.year}/${month.month}/transactions`)
		.set("Authorization", month.authorization);
	expect(response.status).toBe(200);
	const rows = response.body as RowResponseBody[];

	for (const row of rows) expectSelfConsistentRow(row, month.sections);
	await expectRowsStoredAsListed(month.periodId, rows);
	await expectStoredInvariants();

	return rows;
}

export function expectSelfConsistentRow(
	row: RowResponseBody,
	sections: SectionShare[]
): void {
	const section = sections.find(({ id }) => id === row.sectionId);
	expect(section).toBeDefined();
	if (!section) return;

	expect(row).toEqual({
		...row,
		amount:
			row.items.length > 0
				? row.items.reduce((sum, { amount }) => sum + amount, 0)
				: row.amount,
		myShare: rowShareOf(row, section),
		paidAt: row.paid ? (expect.any(String) as string) : null,
		items: row.items.map(item => ({ ...item, myShare: itemShareOf(item) }))
	});
	if (row.paidAt !== null)
		expect(Number.isNaN(Date.parse(row.paidAt))).toBe(false);
}

export async function expectStoredInvariants(): Promise<void> {
	const dataSource = testApp().get(DataSource);
	const idsOf = async (sql: string): Promise<string[]> =>
		(await dataSource.query<{ id: string }[]>(sql)).map(({ id }) => id);

	expect({
		amountsOutOfStepWithItems: await idsOf(`
			SELECT t.id FROM transactions t
			JOIN transaction_items i ON i.transaction_id = t.id
			GROUP BY t.id, t.amount
			HAVING t.amount <> SUM(i.amount)
		`),
		paidOutOfStepWithPaidAt: await idsOf(`
			SELECT id FROM transactions WHERE paid <> (paid_at IS NOT NULL)
		`),
		rowsWithoutMonth: await idsOf(`
			SELECT t.id FROM transactions t
			LEFT JOIN sections s ON s.id = t.section_id
			LEFT JOIN periods p ON p.id = s.period_id
			WHERE p.id IS NULL
		`),
		itemsWithoutRow: await idsOf(`
			SELECT i.id FROM transaction_items i
			LEFT JOIN transactions t ON t.id = i.transaction_id
			WHERE t.id IS NULL
		`)
	}).toEqual({
		amountsOutOfStepWithItems: [],
		paidOutOfStepWithPaidAt: [],
		rowsWithoutMonth: [],
		itemsWithoutRow: []
	});
}

export async function storedRowsOfPeriod(
	periodId: string
): Promise<StoredRow[]> {
	return await testApp()
		.get(DataSource)
		.query<StoredRow[]>(
			`SELECT t.id, t.section_id AS "sectionId", t.amount, t.paid, t.paid_at AS "paidAt"
			FROM transactions t JOIN sections s ON s.id = t.section_id
			WHERE s.period_id = $1 ORDER BY t.id`,
			[periodId]
		);
}

export async function storedItemsOfPeriod(
	periodId: string
): Promise<StoredItem[]> {
	return await testApp()
		.get(DataSource)
		.query<StoredItem[]>(
			`SELECT i.id, i.transaction_id AS "transactionId", i.amount
			FROM transaction_items i
			JOIN transactions t ON t.id = i.transaction_id
			JOIN sections s ON s.id = t.section_id
			WHERE s.period_id = $1 ORDER BY i.id`,
			[periodId]
		);
}

export function expectedRowBody(
	row: RowState,
	sections: SectionShare[]
): RowResponseBody {
	const section = sections.find(({ id }) => id === row.sectionId);
	if (!section) throw new Error(`Unknown section ${row.sectionId}`);

	return {
		id: row.id,
		sectionId: row.sectionId,
		description: row.description,
		amount: row.amount,
		shareType: row.shareType,
		shareValue: row.shareValue,
		myShare: rowShareOf(row, section),
		paid: row.paid,
		paidAt: row.paidAt,
		sortOrder: row.sortOrder,
		notes: null,
		series: null,
		installment: null,
		contactId: null,
		splitContactId: null,
		debtor: null,
		items: [...row.items]
			.sort((first, second) => first.date.localeCompare(second.date))
			.map(item => ({ ...item, myShare: itemShareOf(item) }))
	};
}

export function listedRow(body: unknown): unknown {
	const { propagation: _propagation, ...row } = body as Record<
		string,
		unknown
	>;

	return row;
}

export function expectRecentPaidAt(paidAt: unknown): void {
	expect(typeof paidAt).toBe("string");
	expect(Math.abs(Date.parse(paidAt as string) - Date.now())).toBeLessThan(
		CLOCK_TOLERANCE_MS
	);
}

async function expectRowsStoredAsListed(
	periodId: string,
	rows: RowResponseBody[]
): Promise<void> {
	const byId = (first: { id: string }, second: { id: string }) =>
		first.id.localeCompare(second.id);
	const storedRows = (await storedRowsOfPeriod(periodId)).map(row => ({
		...row,
		paidAt: row.paidAt?.toISOString() ?? null
	}));
	const storedItems = await storedItemsOfPeriod(periodId);

	expect(storedRows.sort(byId)).toEqual(
		rows
			.map(({ id, sectionId, amount, paid, paidAt }) => ({
				id,
				sectionId,
				amount,
				paid,
				paidAt
			}))
			.sort(byId)
	);
	expect(storedItems.sort(byId)).toEqual(
		rows
			.flatMap(row =>
				row.items.map(({ id, amount }) => ({
					id,
					transactionId: row.id,
					amount
				}))
			)
			.sort(byId)
	);
}

async function atStep(label: string, run: () => Promise<void>): Promise<void> {
	try {
		await run();
	} catch (error) {
		if (error instanceof Error)
			error.message = `${label}\n${error.message}`;
		throw error;
	}
}

function emptyModel(): MonthModel {
	return {
		rows: [],
		goneRowIds: [],
		goneItems: [],
		labelOrder: new Map(),
		nextLabel: 0
	};
}

function nextAction(
	random: SeededRandom,
	model: MonthModel,
	month: ErraticMonth,
	weights: ActionWeights
): ErraticAction {
	const kind = weightedKind(random, weights);
	const rowsWithItems = model.rows.filter(({ items }) => items.length > 0);
	if (kind === "createRow" || model.rows.length === 0)
		return { kind: "createRow", body: newRowBody(random, model, month) };

	const row = random.pick(model.rows);
	const rowId = staleOr(random, model.goneRowIds, row.id);
	switch (kind) {
		case "patchRow":
			return {
				kind,
				rowId,
				body: rowPatch(random, model, month, row)
			};
		case "deleteRow":
			return { kind, rowId };
		case "createItem":
			return { kind, rowId, body: newItemBody(random, model) };
		default:
			break;
	}
	if (rowsWithItems.length === 0)
		return { kind: "createItem", rowId, body: newItemBody(random, model) };

	const owner = random.pick(rowsWithItems);
	const item = random.pick(owner.items);
	const target =
		model.goneItems.length > 0 && random.chance(STALE_TARGET_PROBABILITY)
			? random.pick(model.goneItems)
			: { rowId: owner.id, itemId: item.id };

	return kind === "patchItem"
		? { kind, ...target, body: itemPatch(random, model, item) }
		: { kind: "deleteItem", ...target };
}

function burstOf(
	random: SeededRandom,
	model: MonthModel,
	month: ErraticMonth,
	weights: ActionWeights
): ErraticAction[] {
	const pattern = random.int(0, 2);
	if (pattern === 2)
		return Array.from({ length: random.int(2, 4) }, () =>
			nextAction(random, model, month, weights)
		);

	const action = nextAction(random, model, month, weights);
	return Array.from({ length: pattern + 2 }, () => action);
}

function weightedKind(
	random: SeededRandom,
	weights: ActionWeights
): ActionKind {
	const total = ACTION_KINDS.reduce((sum, kind) => sum + weights[kind], 0);
	let remaining = random.float() * total;
	for (const kind of ACTION_KINDS) {
		remaining -= weights[kind];
		if (remaining < 0) return kind;
	}

	return "createRow";
}

function staleOr<T>(random: SeededRandom, gone: T[], live: T): T {
	return gone.length > 0 && random.chance(STALE_TARGET_PROBABILITY)
		? random.pick(gone)
		: live;
}

function label(random: SeededRandom, model: MonthModel): string {
	model.nextLabel++;
	const description = `${random.pick(DESCRIPTIONS)} ${model.nextLabel}`;
	model.labelOrder.set(description.trim(), model.nextLabel);

	return description;
}

function randomAmount(random: SeededRandom): number {
	if (random.chance(0.2))
		return random.int(-SMALL_AMOUNT_LIMIT, SMALL_AMOUNT_LIMIT);

	return random.int(-AMOUNT_LIMIT / 5, AMOUNT_LIMIT);
}

function randomShare(random: SeededRandom): Share {
	const roll = random.int(0, 2);
	if (roll === 0) return { ...EMPTY_SHARE };
	if (roll === 1)
		return { shareType: "percent", shareValue: random.int(0, MAX_PERCENT) };

	return { shareType: "fixed", shareValue: random.int(0, FIXED_SHARE_LIMIT) };
}

function invalidSharePatch(random: SeededRandom, current: Share): Body {
	if (random.chance(0.5))
		return { shareType: "percent", shareValue: random.int(101, 1000) };

	return current.shareType === null
		? { shareType: random.pick(SHARE_TYPES) }
		: { shareValue: null };
}

function newRowBody(
	random: SeededRandom,
	model: MonthModel,
	month: ErraticMonth
): Body {
	const share = random.chance(0.5) ? randomShare(random) : undefined;

	return {
		sectionId: random.pick(month.sections).id,
		description: label(random, model),
		amount: randomAmount(random),
		...share,
		...(random.chance(0.3) ? { paid: random.chance(0.5) } : {})
	};
}

function rowPatch(
	random: SeededRandom,
	model: MonthModel,
	month: ErraticMonth,
	row: RowState
): Body {
	switch (random.pick(ROW_PATCH_KINDS)) {
		case "rename":
			return { description: label(random, model) };
		case "amount":
			return {
				amount:
					row.items.length > 0 && random.chance(0.5)
						? row.amount
						: randomAmount(random)
			};
		case "share":
			return { ...randomShare(random) };
		case "invalidShare":
			return invalidSharePatch(random, row);
		case "paid":
			return { paid: random.chance(0.5) };
		case "move":
			return { sectionId: random.pick(month.sections).id };
		case "moveAway":
			return { sectionId: month.foreignSectionId };
		default:
			return {
				description: label(random, model),
				paid: random.chance(0.5),
				...randomShare(random)
			};
	}
}

function newItemBody(random: SeededRandom, model: MonthModel): Body {
	const share = random.chance(INVALID_SHARE_PROBABILITY)
		? invalidSharePatch(random, EMPTY_SHARE)
		: randomShare(random);
	const omitEmptyShare = share.shareType === null && random.chance(0.5);

	return {
		description: label(random, model),
		amount: randomAmount(random),
		date: random.pick(ITEM_DATES),
		...(omitEmptyShare ? {} : share)
	};
}

function itemPatch(
	random: SeededRandom,
	model: MonthModel,
	item: ItemState
): Body {
	switch (random.pick(ITEM_PATCH_KINDS)) {
		case "rename":
			return { description: label(random, model) };
		case "amount":
			return { amount: randomAmount(random) };
		case "share":
			return { ...randomShare(random) };
		case "invalidShare":
			return invalidSharePatch(random, item);
		default:
			return { date: random.pick(ITEM_DATES) };
	}
}

async function send(
	month: ErraticMonth,
	action: ErraticAction
): Promise<Response> {
	const rowsPath = `/v1/periods/${month.year}/${month.month}/transactions`;
	const authorization = month.authorization;

	switch (action.kind) {
		case "createRow":
			return await api()
				.post(rowsPath)
				.set("Authorization", authorization)
				.send(action.body);
		case "patchRow":
			return await api()
				.patch(`${rowsPath}/${action.rowId}`)
				.set("Authorization", authorization)
				.send(action.body);
		case "deleteRow":
			return await api()
				.delete(`${rowsPath}/${action.rowId}`)
				.set("Authorization", authorization);
		case "createItem":
			return await api()
				.post(`${rowsPath}/${action.rowId}/items`)
				.set("Authorization", authorization)
				.send(action.body);
		case "patchItem":
			return await api()
				.patch(`${rowsPath}/${action.rowId}/items/${action.itemId}`)
				.set("Authorization", authorization)
				.send(action.body);
		case "deleteItem":
			return await api()
				.delete(`${rowsPath}/${action.rowId}/items/${action.itemId}`)
				.set("Authorization", authorization);
	}
}

function codeOf(response: Response): string | undefined {
	return (response.body as { code?: string }).code;
}

export function outcomeOf(response: Response): string {
	return response.status < 300
		? String(response.status)
		: `${response.status} ${codeOf(response) ?? ""}`;
}

function isValidShare({ shareType, shareValue }: Share): boolean {
	if (shareType === null || shareValue === null)
		return shareType === null && shareValue === null;

	return shareType === "fixed" || shareValue <= MAX_PERCENT;
}

function hasShareFields(body: Body): boolean {
	return "shareType" in body || "shareValue" in body;
}

function mergedShare(current: Share, body: Body): Share {
	return {
		shareType: ("shareType" in body
			? body.shareType
			: current.shareType) as ShareType | null,
		shareValue: ("shareValue" in body
			? body.shareValue
			: current.shareValue) as number | null
	};
}

function isAlwaysInvalidShare(body: Body): boolean {
	return (
		"shareType" in body &&
		"shareValue" in body &&
		!isValidShare(mergedShare(EMPTY_SHARE, body))
	);
}

function mayBeInvalidShare(body: Body): boolean {
	if (!hasShareFields(body)) return false;

	return (
		!("shareType" in body && "shareValue" in body) ||
		isAlwaysInvalidShare(body)
	);
}

function shareFailures(current: Share | undefined, body: Body): string[] {
	if (!current) return mayBeInvalidShare(body) ? [INVALID_SHARE] : [];

	return isValidShare(mergedShare(current, body)) ? [] : [INVALID_SHARE];
}

function liveRow(model: MonthModel, rowId: string): RowState | undefined {
	return model.rows.find(({ id }) => id === rowId);
}

function isMonthSection(month: ErraticMonth, sectionId: unknown): boolean {
	return month.sections.some(({ id }) => id === sectionId);
}

function expectationFor(
	model: MonthModel,
	month: ErraticMonth,
	action: ErraticAction
): Expectation {
	switch (action.kind) {
		case "createRow":
			return {
				outcomes: ["201"],
				apply: response => addRow(model, action.body, response)
			};
		case "deleteRow": {
			const row = liveRow(model, action.rowId);
			if (!row) return { outcomes: [ROW_NOT_FOUND] };

			return {
				outcomes: ["204"],
				apply: () => {
					removeRow(model, row);
					return undefined;
				}
			};
		}
		case "patchRow":
			return rowPatchExpectation(model, month, action.rowId, action.body);
		case "createItem": {
			const row = liveRow(model, action.rowId);
			const failures = [
				...(row ? [] : [ROW_NOT_FOUND]),
				...shareFailures(EMPTY_SHARE, action.body)
			];
			if (failures.length > 0 || !row) return { outcomes: failures };

			return {
				outcomes: ["201"],
				apply: response => addItem(model, row, action.body, response)
			};
		}
		case "patchItem":
		case "deleteItem":
			return itemExpectation(model, action);
	}
}

function rowPatchExpectation(
	model: MonthModel,
	month: ErraticMonth,
	rowId: string,
	body: Body
): Expectation {
	const row = liveRow(model, rowId);
	if (!row)
		return { outcomes: [ROW_NOT_FOUND, ...shareFailures(undefined, body)] };

	const failures = [
		...shareFailures(row, body),
		...(row.items.length > 0 &&
		"amount" in body &&
		body.amount !== row.amount
			? [AMOUNT_FROM_ITEMS]
			: []),
		...("sectionId" in body && !isMonthSection(month, body.sectionId)
			? [SECTION_NOT_FOUND]
			: [])
	];
	if (failures.length > 0) return { outcomes: failures };

	return {
		outcomes: ["200"],
		apply: response => patchRow(row, body, response)
	};
}

function itemExpectation(
	model: MonthModel,
	action: Extract<ErraticAction, { kind: "patchItem" | "deleteItem" }>
): Expectation {
	const body = action.kind === "patchItem" ? action.body : {};
	const row = liveRow(model, action.rowId);
	const item = row?.items.find(({ id }) => id === action.itemId);
	if (!row || !item)
		return {
			outcomes: [
				row ? ITEM_NOT_FOUND : ROW_NOT_FOUND,
				...shareFailures(undefined, body)
			]
		};
	if (action.kind === "deleteItem")
		return {
			outcomes: ["204"],
			apply: () => {
				removeItem(model, row, item);
				return undefined;
			}
		};

	const failures = shareFailures(item, body);
	if (failures.length > 0) return { outcomes: failures };

	return {
		outcomes: ["200"],
		apply: () => {
			Object.assign(item, itemFields(body));
			row.amount = sumOf(row.items);
			return row;
		}
	};
}

function raceOutcomes(action: ErraticAction, month: ErraticMonth): string[] {
	const body = "body" in action ? action.body : {};
	const alwaysInvalid = isAlwaysInvalidShare(body);
	const shareOutcomes = mayBeInvalidShare(body) ? [INVALID_SHARE] : [];

	switch (action.kind) {
		case "createRow":
			return ["201"];
		case "deleteRow":
			return ["204", ROW_NOT_FOUND];
		case "patchRow":
			if ("sectionId" in body && !isMonthSection(month, body.sectionId))
				return [SECTION_NOT_FOUND, ROW_NOT_FOUND];
			return [
				...(alwaysInvalid ? [] : ["200"]),
				ROW_NOT_FOUND,
				...shareOutcomes,
				...("amount" in body ? [AMOUNT_FROM_ITEMS] : [])
			];
		case "createItem":
			return [
				...(alwaysInvalid ? [] : ["201"]),
				ROW_NOT_FOUND,
				...shareOutcomes
			];
		case "patchItem":
			return [
				...(alwaysInvalid ? [] : ["200"]),
				ROW_NOT_FOUND,
				ITEM_NOT_FOUND,
				...shareOutcomes
			];
		case "deleteItem":
			return ["204", ROW_NOT_FOUND, ITEM_NOT_FOUND];
	}
}

function rowFields(body: Body): Partial<RowState> {
	const fields: Partial<RowState> = {};
	if (typeof body.description === "string")
		fields.description = body.description.trim();
	if (typeof body.amount === "number") fields.amount = body.amount;
	if (typeof body.sectionId === "string") fields.sectionId = body.sectionId;
	if (typeof body.paid === "boolean") fields.paid = body.paid;
	if ("shareType" in body)
		fields.shareType = body.shareType as ShareType | null;
	if ("shareValue" in body)
		fields.shareValue = body.shareValue as number | null;

	return fields;
}

function itemFields(body: Body): Partial<ItemState> {
	const fields: Partial<ItemState> = {};
	if (typeof body.description === "string")
		fields.description = body.description.trim();
	if (typeof body.amount === "number") fields.amount = body.amount;
	if (typeof body.date === "string") fields.date = body.date;
	if ("shareType" in body)
		fields.shareType = body.shareType as ShareType | null;
	if ("shareValue" in body)
		fields.shareValue = body.shareValue as number | null;

	return fields;
}

function addRow(model: MonthModel, body: Body, response: Response): RowState {
	const created = response.body as RowResponseBody;
	const row: RowState = {
		id: created.id,
		sectionId: "",
		description: "",
		amount: 0,
		...EMPTY_SHARE,
		paid: false,
		paidAt: null,
		sortOrder: nextSortOrderIn(model, body.sectionId),
		items: [],
		...rowFields(body)
	};
	if (row.paid) {
		expectRecentPaidAt(created.paidAt);
		row.paidAt = created.paidAt;
	}
	model.rows.push(row);

	return row;
}

function nextSortOrderIn(model: MonthModel, sectionId: unknown): number {
	const taken = model.rows
		.filter(row => row.sectionId === sectionId)
		.map(({ sortOrder }) => sortOrder);

	return Math.max(-1, ...taken) + 1;
}

function inListingOrder(rows: RowState[]): RowState[] {
	return [...rows].sort(
		(first, second) => first.sortOrder - second.sortOrder
	);
}

function patchRow(row: RowState, body: Body, response: Response): RowState {
	const wasPaid = row.paid;
	Object.assign(row, rowFields(body));
	const patched = response.body as RowResponseBody;
	if (row.paid && !wasPaid) {
		expectRecentPaidAt(patched.paidAt);
		row.paidAt = patched.paidAt;
	}
	if (!row.paid) row.paidAt = null;

	return row;
}

function removeRow(model: MonthModel, row: RowState): void {
	model.rows = model.rows.filter(({ id }) => id !== row.id);
	model.goneRowIds.push(row.id);
	model.goneItems.push(
		...row.items.map(item => ({ rowId: row.id, itemId: item.id }))
	);
}

function addItem(
	model: MonthModel,
	row: RowState,
	body: Body,
	response: Response
): RowState {
	const known = new Set(row.items.map(({ id }) => id));
	const created = (response.body as RowResponseBody).items.filter(
		({ id }) => !known.has(id)
	);
	expect(created).toHaveLength(1);
	row.items.push({
		id: created[0].id,
		description: "",
		amount: 0,
		date: "",
		...EMPTY_SHARE,
		...itemFields(body)
	});
	row.amount = sumOf(row.items);

	return row;
}

function removeItem(model: MonthModel, row: RowState, item: ItemState): void {
	row.items = row.items.filter(({ id }) => id !== item.id);
	if (row.items.length > 0) row.amount = sumOf(row.items);
	model.goneItems.push({ rowId: row.id, itemId: item.id });
}

function sumOf(items: ItemState[]): number {
	return items.reduce((sum, { amount }) => sum + amount, 0);
}

function resync(model: MonthModel, rows: RowResponseBody[]): void {
	const listed = new Set(rows.map(({ id }) => id));
	for (const row of model.rows)
		if (!listed.has(row.id)) removeRow(model, row);

	const previousRows = model.rows;
	model.rows = sortedLike(previousRows, rows, model.labelOrder).map(row => {
		const previousItems =
			previousRows.find(({ id }) => id === row.id)?.items ?? [];
		const listedItems = new Set(row.items.map(({ id }) => id));
		for (const item of previousItems)
			if (!listedItems.has(item.id))
				model.goneItems.push({ rowId: row.id, itemId: item.id });

		return {
			...toRowState(row),
			items: sortedLike(previousItems, row.items, model.labelOrder).map(
				toItemState
			)
		};
	});
}

function sortedLike<Entry extends { id: string; description: string }>(
	previous: { id: string }[],
	current: Entry[],
	labelOrder: Map<string, number>
): Entry[] {
	const rank = (entry: Entry): number => {
		const index = previous.findIndex(({ id }) => id === entry.id);
		if (index !== -1) return index;

		return previous.length + (labelOrder.get(entry.description) ?? 0);
	};

	return [...current].sort((first, second) => rank(first) - rank(second));
}

function toRowState(body: RowResponseBody): RowState {
	return {
		id: body.id,
		sectionId: body.sectionId,
		description: body.description,
		amount: body.amount,
		shareType: body.shareType,
		shareValue: body.shareValue,
		paid: body.paid,
		paidAt: body.paidAt,
		sortOrder: body.sortOrder,
		items: body.items.map(toItemState)
	};
}

function toItemState(body: ItemResponseBody): ItemState {
	return {
		id: body.id,
		description: body.description,
		amount: body.amount,
		shareType: body.shareType,
		shareValue: body.shareValue,
		date: body.date
	};
}
