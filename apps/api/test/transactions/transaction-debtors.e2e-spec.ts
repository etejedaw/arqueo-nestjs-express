import type { Response } from "supertest";

import type { Section } from "../../src/sections/entities/section.entity";
import { useTestApp } from "../helpers/app.helper";
import {
	monthPath,
	send,
	setupMonths,
	UNKNOWN_ID
} from "../helpers/contacts.helper";
import {
	createContact,
	createInactiveContact,
	createSection,
	createTransaction,
	createTransactionItem,
	seriesById
} from "../helpers/factories.helper";
import { expectError, expectValidationError } from "../helpers/http.helper";
import {
	expectSeriesInvariants,
	seriesIdsOfUser,
	seriesMonths
} from "../helpers/series.helper";

const SEPTEMBER = 9;
const FULL_AMOUNT = 510_000;
const DEBT = 210_000;

useTestApp();

interface RowBody {
	id: string;
	sectionId: string;
	description: string;
	amount: number;
	contactId: string | null;
	installment: { number: number; total: number } | null;
	series: { id: string; endedAt: string | null } | null;
	debtor: {
		contactId: string;
		amount: number;
		sectionId: string | null;
	} | null;
	propagation?: unknown;
}

interface Scenario {
	userId: string;
	authorization: string;
	contactId: string;
	credits: Section[];
	others: Section[];
}

async function setup(...months: number[]): Promise<Scenario> {
	const {
		userId,
		authorization,
		months: periods
	} = await setupMonths(...(months.length > 0 ? months : [SEPTEMBER]));
	const credits: Section[] = [];
	const others: Section[] = [];
	for (const { id } of periods) {
		credits.push(await createSection(id, { code: "creditos" }));
		others.push(await createSection(id, { code: "otros", type: "income" }));
	}
	const contact = await createContact(userId);

	return { userId, authorization, contactId: contact.id, credits, others };
}

function debtorIn(scenario: Scenario, overrides: object = {}): object {
	return {
		contactId: scenario.contactId,
		amount: DEBT,
		sectionId: scenario.others[0].id,
		...overrides
	};
}

async function postRipley(
	scenario: Scenario,
	scope: string,
	overrides: object = {}
): Promise<Response> {
	return await send(
		"post",
		monthPath(SEPTEMBER, `/transactions?scope=${scope}`),
		scenario.authorization,
		{
			sectionId: scenario.credits[0].id,
			description: "Ripley",
			amount: FULL_AMOUNT,
			installment: { number: 3, total: 8 },
			...overrides
		}
	);
}

async function createRipley(
	scenario: Scenario,
	scope = "following"
): Promise<RowBody> {
	const response = await postRipley(scenario, scope, {
		debtor: debtorIn(scenario)
	});
	expect(response.status).toBe(201);

	return response.body as RowBody;
}

async function patchRow(
	{ authorization }: Scenario,
	id: string,
	scope: string,
	body: object,
	month = SEPTEMBER
): Promise<Response> {
	return await send(
		"patch",
		monthPath(month, `/transactions/${id}?scope=${scope}`),
		authorization,
		body
	);
}

async function deleteRow(
	{ authorization }: Scenario,
	id: string,
	scope: string,
	month = SEPTEMBER
): Promise<void> {
	const response = await send(
		"delete",
		monthPath(month, `/transactions/${id}?scope=${scope}`),
		authorization
	);
	expect(response.status).toBe(204);
}

async function rowsIn(
	{ authorization }: Scenario,
	month: number
): Promise<RowBody[]> {
	const response = await send(
		"get",
		monthPath(month, "/transactions"),
		authorization
	);
	expect(response.status).toBe(200);

	return response.body as RowBody[];
}

async function originalIn(
	scenario: Scenario,
	month: number
): Promise<RowBody | undefined> {
	return (await rowsIn(scenario, month)).find(
		({ amount }) => amount === FULL_AMOUNT
	);
}

async function twinIn(
	scenario: Scenario,
	month: number
): Promise<RowBody | undefined> {
	return (await rowsIn(scenario, month)).find(
		({ amount }) => amount !== FULL_AMOUNT
	);
}

async function twinAmounts(
	scenario: Scenario,
	months: number[]
): Promise<(number | undefined)[]> {
	const amounts = [];
	for (const month of months)
		amounts.push((await twinIn(scenario, month))?.amount);

	return amounts;
}

afterEach(async () => {
	await expectSeriesInvariants();
});

describe("creating an installment with a debtor", () => {
	it("creates the row of the debtor in the income section, in its own series", async () => {
		const scenario = await setup();

		const row = await createRipley(scenario, "this");
		const twin = await twinIn(scenario, SEPTEMBER);

		expect(row.debtor).toEqual(debtorIn(scenario));
		expect(row.contactId).toBeNull();
		expect(twin).toMatchObject({
			sectionId: scenario.others[0].id,
			description: "Ripley Prici",
			amount: DEBT,
			contactId: scenario.contactId,
			installment: { number: 3, total: 8 },
			debtor: null
		});
		expect(twin?.series?.id).not.toBe(row.series?.id);
	});

	it("creates it in the following months too and skips one without the section", async () => {
		const scenario = await setup(9, 10, 11);
		const response = await send(
			"delete",
			monthPath(11, `/sections/${scenario.others[2].id}`),
			scenario.authorization
		);
		expect(response.status).toBe(204);

		const row = await createRipley(scenario);

		expect(row.propagation).toEqual({
			applied: [{ year: 2026, month: 10 }],
			skipped: [{ year: 2026, month: 11 }]
		});
		expect(await twinAmounts(scenario, [10, 11])).toEqual([
			DEBT,
			undefined
		]);
		expect((await originalIn(scenario, 11))?.debtor).toEqual({
			contactId: scenario.contactId,
			amount: DEBT,
			sectionId: null
		});
	});

	it("advances with the series into a new month, also with the contact deactivated", async () => {
		const scenario = await setup();
		await createRipley(scenario, "this");
		await send(
			"patch",
			`/contacts/${scenario.contactId}/deactivate`,
			scenario.authorization
		);

		await send("post", "/periods", scenario.authorization, {
			year: 2026,
			month: 10
		});

		expect(await twinIn(scenario, 10)).toMatchObject({
			description: "Ripley Prici",
			contactId: scenario.contactId,
			installment: { number: 4, total: 8 }
		});
		expect((await originalIn(scenario, 10))?.debtor?.sectionId).toEqual(
			expect.any(String)
		);
	});

	it("ends the series of the debtor with the last installment", async () => {
		const scenario = await setup();

		await postRipley(scenario, "this", {
			installment: { number: 8, total: 8 },
			debtor: debtorIn(scenario)
		});

		const twin = await twinIn(scenario, SEPTEMBER);
		expect(twin?.series?.endedAt).toEqual(expect.any(String));
	});

	it("rejects a debtor on a row that is not an installment", async () => {
		const scenario = await setup();
		const debtor = debtorIn(scenario);
		const { id } = await createTransaction(scenario.credits[0].id);

		for (const recurring of [undefined, true])
			expectValidationError(
				await postRipley(scenario, "this", {
					installment: undefined,
					recurring,
					debtor
				}),
				["debtor"]
			);
		expectValidationError(
			await patchRow(scenario, id, "this", { debtor }),
			["debtor"]
		);
		await patchRow(scenario, id, "this", { recurring: true });
		expectValidationError(
			await patchRow(scenario, id, "this", { debtor }),
			["debtor"]
		);
		expect(await rowsIn(scenario, SEPTEMBER)).toHaveLength(1);
	});

	it("rejects what the debtor cannot point to and creates nothing", async () => {
		const scenario = await setup(9, 10);
		const inactive = await createInactiveContact(scenario.userId);
		const foreign = await setup();

		for (const contactId of [UNKNOWN_ID, foreign.contactId, inactive.id])
			expectError(
				await postRipley(scenario, "this", {
					debtor: debtorIn(scenario, { contactId })
				}),
				404,
				"CONTACT_NOT_FOUND"
			);
		for (const sectionId of [
			UNKNOWN_ID,
			scenario.others[1].id,
			foreign.others[0].id
		])
			expectError(
				await postRipley(scenario, "this", {
					debtor: debtorIn(scenario, { sectionId })
				}),
				404,
				"SECTION_NOT_FOUND"
			);
		for (const invalid of [
			debtorIn(scenario, { sectionId: scenario.credits[0].id }),
			debtorIn(scenario, { amount: 0 }),
			debtorIn(scenario, { amount: 1.5 }),
			debtorIn(scenario, { extra: 1 }),
			[],
			"Prici"
		])
			expectValidationError(
				await postRipley(scenario, "this", { debtor: invalid }),
				["debtor"]
			);
		expect(await rowsIn(scenario, SEPTEMBER)).toEqual([]);
		expect(await seriesIdsOfUser(scenario.userId)).toEqual([]);
	});
});

describe("setting the debtor of an existing row", () => {
	it("creates its row when the row becomes an installment", async () => {
		const scenario = await setup(9, 10);
		const { id } = await createTransaction(scenario.credits[0].id, {
			description: "Ripley",
			amount: FULL_AMOUNT
		});

		const response = await patchRow(scenario, id, "following", {
			installment: { number: 1, total: 2 },
			debtor: debtorIn(scenario)
		});

		expect(response.status).toBe(200);
		expect((response.body as RowBody).debtor).toEqual(debtorIn(scenario));
		expect(await twinAmounts(scenario, [9, 10])).toEqual([DEBT, DEBT]);
	});

	it("fills with scope=following the months a first change left without row", async () => {
		const scenario = await setup(9, 10);
		const created = await postRipley(scenario, "following");
		const { id } = created.body as RowBody;
		const debtor = debtorIn(scenario);

		await patchRow(scenario, id, "this", { debtor });
		expect(await twinAmounts(scenario, [9, 10])).toEqual([DEBT, undefined]);

		const response = await patchRow(scenario, id, "following", { debtor });

		expect((response.body as RowBody).propagation).toEqual({
			applied: [{ year: 2026, month: 10 }],
			skipped: []
		});
		expect(await twinAmounts(scenario, [9, 10])).toEqual([DEBT, DEBT]);
		expect(await seriesIdsOfUser(scenario.userId)).toHaveLength(2);
	});

	it("creates the missing row of the month, also with the contact deactivated", async () => {
		const scenario = await setup();
		const { id } = await createRipley(scenario);
		const twin = await twinIn(scenario, SEPTEMBER);
		await deleteRow(scenario, twin?.id ?? "", "this");
		await send(
			"patch",
			`/contacts/${scenario.contactId}/deactivate`,
			scenario.authorization
		);

		const response = await patchRow(scenario, id, "this", {
			debtor: debtorIn(scenario)
		});

		expect(response.status).toBe(200);
		expect(await twinIn(scenario, SEPTEMBER)).toMatchObject({
			description: "Ripley Prici",
			amount: DEBT
		});
	});

	it("does not go past the month where the installment was cut", async () => {
		const scenario = await setup(9, 10);
		const created = await postRipley(scenario, "following");
		const { id } = created.body as RowBody;
		await patchRow(scenario, id, "this", { recurring: false });

		await patchRow(scenario, id, "following", {
			debtor: debtorIn(scenario)
		});

		expect(await twinAmounts(scenario, [9, 10])).toEqual([DEBT, undefined]);
		const twin = await twinIn(scenario, SEPTEMBER);
		expect(twin?.series?.endedAt).toEqual(expect.any(String));
	});
});

describe("changing the debtor", () => {
	it.each([
		["this", [100, DEBT]],
		["following", [100, 100]]
	])("changes the amount with scope=%s", async (scope, amounts) => {
		const scenario = await setup(9, 10);
		const { id } = await createRipley(scenario);

		const response = await patchRow(scenario, id, scope, {
			debtor: debtorIn(scenario, { amount: 100 })
		});

		expect((response.body as RowBody).debtor?.amount).toBe(100);
		expect(await twinAmounts(scenario, [9, 10])).toEqual(amounts);
		expect((await originalIn(scenario, 10))?.debtor?.amount).toBe(
			amounts[1]
		);
	});

	it("changes the contact and the text, and moves the rows to the new section", async () => {
		const scenario = await setup(9, 10);
		const { id } = await createRipley(scenario);
		const juan = await createContact(scenario.userId, { name: "Juan" });
		const bonus: Section[] = [];
		for (const { periodId } of scenario.others)
			bonus.push(
				await createSection(periodId, { code: "bonos", type: "income" })
			);

		await patchRow(scenario, id, "following", {
			debtor: { contactId: juan.id, amount: 5, sectionId: bonus[0].id }
		});

		for (const [index, month] of [9, 10].entries())
			expect(await twinIn(scenario, month)).toMatchObject({
				description: "Ripley Juan",
				contactId: juan.id,
				amount: 5,
				sectionId: bonus[index].id
			});
	});

	it("keeps the text of the row when only the original is renamed", async () => {
		const scenario = await setup();
		const { id } = await createRipley(scenario);

		await patchRow(scenario, id, "following", { description: "CMR" });

		expect((await twinIn(scenario, SEPTEMBER))?.description).toBe(
			"Ripley Prici"
		);
	});

	it("does not change by hand the amount of a row with items", async () => {
		const scenario = await setup();
		const { id } = await createRipley(scenario);
		const twin = await twinIn(scenario, SEPTEMBER);
		await createTransactionItem(twin?.id ?? "", { amount: DEBT });

		expectError(
			await patchRow(scenario, id, "this", {
				debtor: debtorIn(scenario, { amount: 1 })
			}),
			409,
			"TRANSACTION_AMOUNT_FROM_ITEMS"
		);
	});

	it("only accepts a deactivated contact if it is the one it had", async () => {
		const scenario = await setup();
		const { id } = await createRipley(scenario);
		const inactive = await createInactiveContact(scenario.userId);
		await send(
			"patch",
			`/contacts/${scenario.contactId}/deactivate`,
			scenario.authorization
		);

		const same = await patchRow(scenario, id, "following", {
			debtor: debtorIn(scenario, { amount: 9 })
		});
		const other = await patchRow(scenario, id, "following", {
			debtor: debtorIn(scenario, { contactId: inactive.id })
		});

		expect(same.status).toBe(200);
		expectError(other, 404, "CONTACT_NOT_FOUND");
	});
});

describe("removing the debtor", () => {
	it("removes its rows from this month on, keeps the past ones and lets a new one start", async () => {
		const scenario = await setup(9, 10, 11);
		await createRipley(scenario);
		const october = await originalIn(scenario, 10);

		const response = await patchRow(
			scenario,
			october?.id ?? "",
			"following",
			{ debtor: null },
			10
		);

		expect(response.body).toMatchObject({
			debtor: null,
			propagation: { applied: [{ year: 2026, month: 11 }], skipped: [] }
		});
		expect(await twinAmounts(scenario, [9, 10, 11])).toEqual([
			DEBT,
			undefined,
			undefined
		]);
		expect((await originalIn(scenario, 9))?.debtor).toEqual(
			debtorIn(scenario)
		);
		expect((await originalIn(scenario, 11))?.debtor).toBeNull();

		await patchRow(
			scenario,
			october?.id ?? "",
			"following",
			{
				debtor: debtorIn(scenario, { sectionId: scenario.others[1].id })
			},
			10
		);
		expect(await twinAmounts(scenario, [9, 10, 11])).toEqual([
			DEBT,
			DEBT,
			DEBT
		]);
		const twin = await twinIn(scenario, 10);
		expect(twin?.series?.endedAt).toBeNull();
	});

	it("removes with scope=this only the row of the month and goes on", async () => {
		const scenario = await setup(9, 10);
		const { id } = await createRipley(scenario);

		const response = await patchRow(scenario, id, "this", { debtor: null });

		expect((response.body as RowBody).debtor?.sectionId).toBeNull();
		expect(await twinAmounts(scenario, [9, 10])).toEqual([undefined, DEBT]);
	});

	it("leaves the installment without debtor when that was its only row", async () => {
		const scenario = await setup();
		const { id } = await createRipley(scenario);

		const response = await patchRow(scenario, id, "this", { debtor: null });

		expect((response.body as RowBody).debtor).toBeNull();
	});

	it("does nothing on a row without debtor", async () => {
		const scenario = await setup();
		const { id } = await createTransaction(scenario.credits[0].id);

		const response = await patchRow(scenario, id, "this", { debtor: null });

		expect(response.status).toBe(200);
		expect((response.body as RowBody).debtor).toBeNull();
	});
});

describe("cutting or deleting the original installment", () => {
	it("cuts the series of the debtor with recurring: false", async () => {
		const scenario = await setup(9, 10);
		const { id } = await createRipley(scenario);

		await patchRow(scenario, id, "this", { recurring: false });

		expect(await twinAmounts(scenario, [9, 10])).toEqual([DEBT, undefined]);
		const twin = await twinIn(scenario, SEPTEMBER);
		expect(twin?.series?.endedAt).toEqual(expect.any(String));
	});

	it("sets and removes the debtor in the same change that cuts it", async () => {
		const scenario = await setup(9, 10);
		const { id } = await createRipley(scenario);

		await patchRow(scenario, id, "following", {
			recurring: false,
			debtor: debtorIn(scenario, { amount: 7 })
		});
		expect(await twinAmounts(scenario, [9, 10])).toEqual([7, undefined]);

		await patchRow(scenario, id, "this", {
			recurring: false,
			debtor: null
		});
		expect(await twinAmounts(scenario, [9, 10])).toEqual([
			undefined,
			undefined
		]);
	});

	it("deletes the rows of the debtor from this month on with scope=following", async () => {
		const scenario = await setup(9, 10, 11);
		await createRipley(scenario);
		const october = await originalIn(scenario, 10);

		await deleteRow(scenario, october?.id ?? "", "following", 10);

		expect(await rowsIn(scenario, 10)).toEqual([]);
		expect(await rowsIn(scenario, 11)).toEqual([]);
		expect(await rowsIn(scenario, SEPTEMBER)).toHaveLength(2);
		for (const id of await seriesIdsOfUser(scenario.userId))
			expect((await seriesById(id))?.endedAt).not.toBeNull();
	});

	it("leaves the row of the debtor when only the original of the month is deleted", async () => {
		const scenario = await setup(9, 10);
		const { id } = await createRipley(scenario);

		await deleteRow(scenario, id, "this");

		expect(await twinAmounts(scenario, [9, 10])).toEqual([DEBT, DEBT]);
	});
});

describe("simultaneous requests", () => {
	it("creates a single row per month with a double click", async () => {
		const scenario = await setup(9, 10);
		const created = await postRipley(scenario, "following");
		const { id } = created.body as RowBody;
		const body = { debtor: debtorIn(scenario) };

		const responses = await Promise.all(
			[1, 2, 3].map(() => patchRow(scenario, id, "following", body))
		);

		expect(responses.map(({ status }) => status)).toEqual([200, 200, 200]);
		expect(await rowsIn(scenario, 9)).toHaveLength(2);
		expect(await rowsIn(scenario, 10)).toHaveLength(2);
	});

	it("does not lose the row of a month created at the same time", async () => {
		const scenario = await setup();
		const created = await postRipley(scenario, "this");
		const { id } = created.body as RowBody;

		const [patched, month] = await Promise.all([
			patchRow(scenario, id, "following", { debtor: debtorIn(scenario) }),
			send("post", "/periods", scenario.authorization, {
				year: 2026,
				month: 10
			})
		]);

		expect([patched.status, month.status]).toEqual([200, 201]);
		const twin = await twinIn(scenario, SEPTEMBER);
		expect(await seriesMonths(twin?.series?.id ?? "")).toEqual([
			"2026-09",
			"2026-10"
		]);
	});

	it("answers each request without a 500 while both series change and a month goes away", async () => {
		const scenario = await setup(9, 10, 11);
		const { id } = await createRipley(scenario);
		const twin = await twinIn(scenario, SEPTEMBER);

		const responses = await Promise.all([
			patchRow(scenario, id, "following", {
				debtor: debtorIn(scenario, { amount: 5 })
			}),
			patchRow(scenario, twin?.id ?? "", "following", { amount: 6 }),
			patchRow(scenario, id, "following", { recurring: false }),
			send("delete", monthPath(10), scenario.authorization),
			patchRow(scenario, id, "this", { debtor: null })
		]);

		for (const { status } of responses)
			expect([200, 204, 404]).toContain(status);
	});
});
