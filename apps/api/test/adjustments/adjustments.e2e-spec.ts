import type { Response } from "supertest";

import { useTestApp } from "../helpers/app.helper";
import {
	Method,
	monthPath,
	send,
	setupMonths,
	UNKNOWN_ID
} from "../helpers/contacts.helper";
import {
	adjustmentsOf,
	createAdjustment,
	createContact,
	createInactiveContact
} from "../helpers/factories.helper";
import {
	expectError,
	expectUnknownFields,
	expectValidationError,
	keysOf
} from "../helpers/http.helper";

const MONTH = 12;
const ADJUSTMENT_KEYS = [
	"amount",
	"contactId",
	"createdAt",
	"description",
	"id",
	"sortOrder",
	"updatedAt"
];
const PATH = monthPath(MONTH, "/adjustments");

useTestApp();

async function setup() {
	const { userId, authorization, months } = await setupMonths(MONTH);
	const contact = await createContact(userId);

	return { userId, authorization, period: months[0], contact };
}

function sortOrderOf(response: Response): number {
	return (response.body as { sortOrder: number }).sortOrder;
}

describe("session on every adjustments endpoint", () => {
	it.each<[Method, string]>([
		["post", ""],
		["patch", `/${UNKNOWN_ID}`],
		["delete", `/${UNKNOWN_ID}`]
	])(
		"%s adjustments%s answers 401 without a session",
		async (method, path) => {
			expectError(
				await send(method, `${PATH}${path}`),
				401,
				"UNAUTHORIZED"
			);
		}
	);
});

describe("POST /v1/periods/:year/:month/adjustments", () => {
	it("creates an adjustment and persists it", async () => {
		const { authorization, period, contact } = await setup();

		const response = await send("post", PATH, authorization, {
			contactId: contact.id,
			description: "  Remanente Crédito ",
			amount: -90_000
		});

		expect(response.status).toBe(201);
		expect(keysOf(response.body)).toEqual(ADJUSTMENT_KEYS);
		expect(response.body).toMatchObject({
			contactId: contact.id,
			description: "Remanente Crédito",
			amount: -90_000,
			sortOrder: 0
		});
		expect(await adjustmentsOf(period.id)).toEqual([
			expect.objectContaining({ contactId: contact.id, amount: -90_000 })
		]);
	});

	it("goes after the last one of its contact unless it brings an order", async () => {
		const { userId, authorization, period, contact } = await setup();
		const other = await createContact(userId, { name: "Juan" });
		await createAdjustment(period.id, contact.id, { sortOrder: 4 });
		const body = { description: "Ajuste", amount: 1 };

		const last = await send("post", PATH, authorization, {
			...body,
			contactId: contact.id
		});
		const first = await send("post", PATH, authorization, {
			...body,
			contactId: other.id
		});
		const given = await send("post", PATH, authorization, {
			...body,
			contactId: contact.id,
			sortOrder: 2
		});

		expect([last, first, given].map(sortOrderOf)).toEqual([5, 0, 2]);
	});

	it.each([
		["contactId", undefined],
		["contactId", null],
		["contactId", "abc"],
		["description", undefined],
		["description", "   "],
		["description", "a".repeat(201)],
		["amount", undefined],
		["amount", 0],
		["amount", 1.5],
		["amount", "90000"],
		["amount", Number.MAX_SAFE_INTEGER + 1],
		["sortOrder", -1],
		["sortOrder", null]
	])("rejects %s: %p", async (field, value) => {
		const { authorization, contact } = await setup();

		expectValidationError(
			await send("post", PATH, authorization, {
				contactId: contact.id,
				description: "Ajuste",
				amount: 1,
				[field]: value
			}),
			[field]
		);
	});

	it("answers 404 for an unknown, foreign or deactivated contact", async () => {
		const { userId, authorization, period } = await setup();
		const foreign = await createContact((await setupMonths()).userId);
		const inactive = await createInactiveContact(userId);

		for (const contactId of [UNKNOWN_ID, foreign.id, inactive.id])
			expectError(
				await send("post", PATH, authorization, {
					contactId,
					description: "Ajuste",
					amount: 1
				}),
				404,
				"CONTACT_NOT_FOUND"
			);
		expect(await adjustmentsOf(period.id)).toEqual([]);
	});

	it("answers 404 for a month that does not exist", async () => {
		const { authorization, contact } = await setup();

		expectError(
			await send("post", monthPath(1, "/adjustments"), authorization, {
				contactId: contact.id,
				description: "Ajuste",
				amount: 1
			}),
			404,
			"PERIOD_NOT_FOUND"
		);
	});

	it("never leaves an adjustment created after its contact was deactivated", async () => {
		const { authorization, period, contact } = await setup();

		const [created, deactivated] = await Promise.all([
			send("post", PATH, authorization, {
				contactId: contact.id,
				description: "Ajuste",
				amount: 1
			}),
			send("patch", `/contacts/${contact.id}/deactivate`, authorization)
		]);

		expect(deactivated.status).toBe(204);
		expect([201, 404]).toContain(created.status);
		expect(await adjustmentsOf(period.id)).toHaveLength(
			created.status === 201 ? 1 : 0
		);
	});
});

describe("PATCH /v1/periods/:year/:month/adjustments/:id", () => {
	it("edits only what comes, also for a deactivated contact", async () => {
		const { userId, authorization, period } = await setup();
		const inactive = await createInactiveContact(userId);
		const { id } = await createAdjustment(period.id, inactive.id);

		const response = await send("patch", `${PATH}/${id}`, authorization, {
			amount: -5,
			sortOrder: 3
		});

		expect(response.status).toBe(200);
		expect(keysOf(response.body)).toEqual(ADJUSTMENT_KEYS);
		expect(response.body).toMatchObject({
			description: "Remanente Crédito",
			amount: -5,
			sortOrder: 3
		});
	});

	it("rejects zero, null and moving it to another contact", async () => {
		const { authorization, period, contact } = await setup();
		const { id } = await createAdjustment(period.id, contact.id);
		const path = `${PATH}/${id}`;

		expectValidationError(
			await send("patch", path, authorization, { amount: 0 }),
			["amount"]
		);
		expectValidationError(
			await send("patch", path, authorization, { description: null }),
			["description"]
		);
		expectUnknownFields(
			await send("patch", path, authorization, { contactId: contact.id }),
			["contactId"]
		);
	});
});

describe("DELETE /v1/periods/:year/:month/adjustments/:id", () => {
	it("deletes it once, also for a deactivated contact", async () => {
		const { userId, authorization, period } = await setup();
		const inactive = await createInactiveContact(userId);
		const { id } = await createAdjustment(period.id, inactive.id);

		const responses = await Promise.all([
			send("delete", `${PATH}/${id}`, authorization),
			send("delete", `${PATH}/${id}`, authorization)
		]);

		expect(responses.map(({ status }) => status).sort()).toEqual([
			204, 404
		]);
		expect(await adjustmentsOf(period.id)).toEqual([]);
	});
});

describe("adjustments that cannot be reached by id", () => {
	it.each<Method>(["patch", "delete"])("%s", async method => {
		const { userId, authorization, contact } = await setup();
		const foreign = await setup();
		const ofAnother = await createAdjustment(
			foreign.period.id,
			foreign.contact.id
		);
		const body = method === "patch" ? { amount: 1 } : undefined;

		for (const id of [UNKNOWN_ID, ofAnother.id])
			expectError(
				await send(method, `${PATH}/${id}`, authorization, body),
				404,
				"ADJUSTMENT_NOT_FOUND"
			);
		expectError(
			await send(method, `${PATH}/abc`, authorization, body),
			400
		);
		expect(contact.ownerUserId).toBe(userId);
		expect(await adjustmentsOf(foreign.period.id)).toHaveLength(1);
	});
});

describe("an adjustment and its month", () => {
	it("goes away with the month and is not copied to the next one", async () => {
		const { authorization, period, contact } = await setup();
		await createAdjustment(period.id, contact.id);

		const next = await send("post", "/periods", authorization, {
			year: 2027,
			month: 1
		});
		const deleted = await send("delete", monthPath(MONTH), authorization);

		expect(await adjustmentsOf((next.body as { id: string }).id)).toEqual(
			[]
		);
		expect(deleted.status).toBe(204);
		expect(await adjustmentsOf(period.id)).toEqual([]);
	});
});
