import { useTestApp } from "../helpers/app.helper";
import {
	monthPath,
	send,
	setupMonths,
	UNKNOWN_ID
} from "../helpers/contacts.helper";
import {
	createAdjustment,
	createContact,
	createInactiveContact,
	createSection,
	createSeries,
	createSplit,
	createTransaction,
	createTransactionItem
} from "../helpers/factories.helper";
import { expectError } from "../helpers/http.helper";

const MONTH = 12;

useTestApp();

async function setup() {
	const { userId, authorization, months } = await setupMonths(MONTH);
	const contact = await createContact(userId);

	return { userId, authorization, periodId: months[0].id, contact };
}

function summaryPath(contactId: string, month = MONTH): string {
	return monthPath(month, `/contacts/${contactId}/summary`);
}

describe("GET /v1/periods/:year/:month/contacts/:contactId/summary", () => {
	it("answers the three groups with their lines in order and the total", async () => {
		const { userId, authorization, periodId, contact } = await setup();
		const others = await createSection(periodId, {
			name: "Otros",
			type: "income",
			sortOrder: 2,
			countsInTotal: false
		});
		const home = await createSection(periodId, {
			name: "Hogar",
			sortOrder: 1,
			shareValue: 50,
			defaultContactId: contact.id
		});
		const series = await createSeries(userId, {
			kind: "installment",
			installmentTotal: 8
		});
		const rent = await createTransaction(home.id, { amount: 950_000 });
		const debt = await createTransaction(others.id, {
			description: "Deuda Prici",
			amount: 70_000,
			contactId: contact.id,
			sortOrder: 1
		});
		const item = await createTransactionItem(debt.id, {
			description: "Farmacia",
			date: "2026-12-03",
			amount: 70_000,
			shareType: "percent",
			shareValue: 50
		});
		const ripley = await createTransaction(others.id, {
			description: "Ripley Prici",
			amount: 210_000,
			contactId: contact.id,
			seriesId: series.id,
			installmentNumber: 3
		});
		const adjustment = await createAdjustment(periodId, contact.id);

		const response = await send(
			"get",
			summaryPath(contact.id),
			authorization
		);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({
			contact: { id: contact.id, name: "Prici", deletedAt: null },
			shared: {
				lines: [
					{
						transactionId: rent.id,
						sectionId: home.id,
						sectionName: "Hogar",
						description: "Arriendo",
						amount: 475_000,
						installment: null,
						items: []
					}
				],
				subtotal: 475_000
			},
			owed: {
				lines: [
					{
						transactionId: ripley.id,
						sectionId: others.id,
						sectionName: "Otros",
						description: "Ripley Prici",
						amount: 210_000,
						installment: { number: 3, total: 8 },
						items: []
					},
					{
						transactionId: debt.id,
						sectionId: others.id,
						sectionName: "Otros",
						description: "Deuda Prici",
						amount: 35_000,
						installment: null,
						items: [
							{
								id: item.id,
								description: "Farmacia",
								date: "2026-12-03",
								amount: 35_000
							}
						]
					}
				],
				subtotal: 245_000
			},
			adjustments: {
				lines: [
					{
						id: adjustment.id,
						description: "Remanente Crédito",
						amount: 90_000,
						sortOrder: 0
					}
				],
				subtotal: 90_000
			},
			total: 810_000
		});
	});

	it("answers empty groups for a deactivated contact without lines", async () => {
		const { userId, authorization } = await setup();
		const inactive = await createInactiveContact(userId);

		const response = await send(
			"get",
			summaryPath(inactive.id),
			authorization
		);

		expect(response.body).toEqual({
			contact: {
				id: inactive.id,
				name: "Prici",
				deletedAt: expect.any(String) as string
			},
			shared: { lines: [], subtotal: 0 },
			owed: { lines: [], subtotal: 0 },
			adjustments: { lines: [], subtotal: 0 },
			total: 0
		});
	});

	it("answers 422 when a total is out of range", async () => {
		const { authorization, periodId, contact } = await setup();
		for (let count = 0; count < 2; count++)
			await createAdjustment(periodId, contact.id, {
				amount: Number.MAX_SAFE_INTEGER
			});

		expectError(
			await send("get", summaryPath(contact.id), authorization),
			422,
			"SUMMARY_OUT_OF_RANGE"
		);
	});

	it("rejects what the user cannot reach", async () => {
		const { authorization, contact } = await setup();
		const foreign = await setup();

		expectError(await send("get", summaryPath(contact.id)), 401);
		for (const id of [UNKNOWN_ID, foreign.contact.id])
			expectError(
				await send("get", summaryPath(id), authorization),
				404,
				"CONTACT_NOT_FOUND"
			);
		expectError(
			await send("get", summaryPath(contact.id, 1), authorization),
			404,
			"PERIOD_NOT_FOUND"
		);
		expectError(
			await send("get", summaryPath("abc"), authorization),
			400,
			"BAD_REQUEST"
		);
	});
});

describe("GET /v1/periods/:year/:month/contact-summaries", () => {
	it("lists by name the contacts with a line or an adjustment, also with total 0", async () => {
		const { userId, authorization, periodId, contact } = await setup();
		const beto = await createInactiveContact(userId, { name: "beto" });
		const ana = await createContact(userId, { name: "Ana" });
		await createContact(userId, { name: "Sin cuentas" });
		const section = await createSection(periodId, {
			shareValue: 50,
			defaultContactId: contact.id
		});
		await createTransaction(section.id, { amount: 1_000 });
		const split = await createTransaction(section.id, { amount: 600 });
		await createSplit(split.id, beto.id);
		await createAdjustment(periodId, ana.id, { amount: 10 });
		await createAdjustment(periodId, ana.id, { amount: -10 });

		const response = await send(
			"get",
			monthPath(MONTH, "/contact-summaries"),
			authorization
		);

		expect(response.status).toBe(200);
		expect(response.body).toEqual([
			{
				contact: { id: ana.id, name: "Ana", deletedAt: null },
				total: 0
			},
			{
				contact: {
					id: beto.id,
					name: "beto",
					deletedAt: expect.any(String) as string
				},
				total: 300
			},
			{
				contact: { id: contact.id, name: "Prici", deletedAt: null },
				total: 500
			}
		]);
	});

	it("rejects a missing session and a month that does not exist", async () => {
		const { authorization } = await setup();

		expectError(
			await send("get", monthPath(MONTH, "/contact-summaries")),
			401
		);
		expectError(
			await send(
				"get",
				monthPath(1, "/contact-summaries"),
				authorization
			),
			404,
			"PERIOD_NOT_FOUND"
		);
	});
});
