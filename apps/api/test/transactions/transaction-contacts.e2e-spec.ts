import type { Response } from "supertest";

import { useTestApp } from "../helpers/app.helper";
import { createUserWithSession } from "../helpers/auth.helper";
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
	sectionsOf
} from "../helpers/factories.helper";
import { expectError, expectValidationError } from "../helpers/http.helper";

const MONTH = 9;
const ROWS = monthPath(MONTH, "/transactions");
const SECTIONS = monthPath(MONTH, "/sections");
const FIELDS = ["contactId", "splitContactId"] as const;

useTestApp();

interface RowBody {
	id: string;
	contactId: string | null;
	splitContactId: string | null;
}

async function setup(...following: number[]) {
	const { userId, authorization, months } = await setupMonths(
		MONTH,
		...following
	);
	const contact = await createContact(userId);
	const sections = [];
	for (const { id } of months)
		sections.push(
			await createSection(id, { code: "hogar", name: "Hogar" })
		);

	return { userId, authorization, months, contact, sections };
}

function rowBody(sectionId: string, extra: object = {}) {
	return { sectionId, description: "Luz", amount: 1_000, ...extra };
}

async function contactsOfMonth(
	month: number,
	authorization: string
): Promise<(string | null)[][]> {
	const response = await send(
		"get",
		monthPath(month, "/transactions"),
		authorization
	);

	return (response.body as RowBody[]).map(row => [
		row.contactId,
		row.splitContactId
	]);
}

async function deactivate(
	id: string,
	authorization: string
): Promise<Response> {
	return await send("patch", `/contacts/${id}/deactivate`, authorization);
}

describe("contacts of a row", () => {
	it("sets both on create, removes them with null and keeps them without the fields", async () => {
		const { authorization, contact, sections } = await setup();

		const created = await send(
			"post",
			ROWS,
			authorization,
			rowBody(sections[0].id, {
				contactId: contact.id,
				splitContactId: contact.id
			})
		);
		const { id } = created.body as RowBody;
		const both = { contactId: contact.id, splitContactId: contact.id };

		expect(created.status).toBe(201);
		expect(created.body).toMatchObject(both);
		const path = `${ROWS}/${id}`;
		expect(
			(await send("patch", path, authorization, { amount: 5 })).body
		).toMatchObject(both);
		const none = { contactId: null, splitContactId: null };
		expect(
			(await send("patch", path, authorization, none)).body
		).toMatchObject(none);
		expect(await contactsOfMonth(MONTH, authorization)).toEqual([
			[null, null]
		]);
	});

	it("replaces the split and accepts it in an income section", async () => {
		const { userId, authorization, months, contact } = await setup();
		const income = await createSection(months[0].id, { type: "income" });
		const juan = await createContact(userId, { name: "Juan" });
		const { id } = await createTransaction(income.id);
		await createSplit(id, contact.id);

		const response = await send("patch", `${ROWS}/${id}`, authorization, {
			splitContactId: juan.id
		});

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({ splitContactId: juan.id });
	});

	describe.each(FIELDS)("%s", field => {
		it("answers 404 for an unknown, foreign or deactivated contact", async () => {
			const { userId, authorization, sections } = await setup();
			const row = await createTransaction(sections[0].id);
			const foreign = await setup();
			const inactive = await createInactiveContact(userId);

			for (const id of [UNKNOWN_ID, foreign.contact.id, inactive.id]) {
				expectError(
					await send(
						"post",
						ROWS,
						authorization,
						rowBody(sections[0].id, { [field]: id })
					),
					404,
					"CONTACT_NOT_FOUND"
				);
				expectError(
					await send("patch", `${ROWS}/${row.id}`, authorization, {
						[field]: id
					}),
					404,
					"CONTACT_NOT_FOUND"
				);
			}
			expect(await contactsOfMonth(MONTH, authorization)).toEqual([
				[null, null]
			]);
		});

		it.each(["abc", 9, [], ""])("rejects %p", async value => {
			const { authorization, sections } = await setup();

			expectValidationError(
				await send(
					"post",
					ROWS,
					authorization,
					rowBody(sections[0].id, { [field]: value })
				),
				[field]
			);
		});

		it("accepts the same contact after it was deactivated", async () => {
			const { authorization, contact, sections } = await setup();
			const row = await createTransaction(sections[0].id, {
				contactId: contact.id
			});
			await createSplit(row.id, contact.id);
			await deactivate(contact.id, authorization);

			const response = await send(
				"patch",
				`${ROWS}/${row.id}`,
				authorization,
				{ [field]: contact.id, amount: 7 }
			);

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				[field]: contact.id,
				amount: 7
			});
		});

		it("only assigns a contact that is being deactivated if it got there first", async () => {
			const { authorization, contact, sections } = await setup();
			const row = await createTransaction(sections[0].id);

			const [patched, deactivated] = await Promise.all([
				send("patch", `${ROWS}/${row.id}`, authorization, {
					[field]: contact.id
				}),
				deactivate(contact.id, authorization)
			]);

			expect(deactivated.status).toBe(204);
			expect([200, 404]).toContain(patched.status);
		});
	});

	it("travel with the series to the following months and to a new one, also deactivated", async () => {
		const { authorization, contact, sections } = await setup(10);
		const both = { contactId: contact.id, splitContactId: contact.id };
		const pair = [contact.id, contact.id];

		const created = await send(
			"post",
			`${ROWS}?scope=following`,
			authorization,
			rowBody(sections[0].id, { recurring: true, ...both })
		);
		await deactivate(contact.id, authorization);
		const next = await send("post", "/periods", authorization, {
			year: 2026,
			month: 11
		});

		expect(created.status).toBe(201);
		expect(next.status).toBe(201);
		expect(await contactsOfMonth(10, authorization)).toEqual([pair]);
		expect(await contactsOfMonth(11, authorization)).toEqual([pair]);
	});

	it("change in the following months only with scope=following", async () => {
		const { userId, authorization, contact, sections } = await setup(10);
		const series = await createSeries(userId);
		const rows = [];
		for (const { id } of sections)
			rows.push(await createTransaction(id, { seriesId: series.id }));
		const path = `${ROWS}/${rows[0].id}`;
		const both = { contactId: contact.id, splitContactId: contact.id };

		await send("patch", path, authorization, both);
		expect(await contactsOfMonth(10, authorization)).toEqual([
			[null, null]
		]);

		const all = await send(
			"patch",
			`${path}?scope=following`,
			authorization,
			both
		);
		expect(all.body).toMatchObject({
			propagation: { applied: [{ year: 2026, month: 10 }], skipped: [] }
		});
		expect(await contactsOfMonth(10, authorization)).toEqual([
			[contact.id, contact.id]
		]);

		await send("patch", `${path}?scope=following`, authorization, {
			splitContactId: null
		});
		expect(await contactsOfMonth(10, authorization)).toEqual([
			[contact.id, null]
		]);
	});

	it("reach the copies when an existing row starts a series", async () => {
		const { authorization, contact, sections } = await setup(10);
		const row = await createTransaction(sections[0].id, {
			contactId: contact.id
		});
		await createSplit(row.id, contact.id);

		await send(
			"patch",
			`${ROWS}/${row.id}?scope=following`,
			authorization,
			{
				recurring: true
			}
		);

		expect(await contactsOfMonth(10, authorization)).toEqual([
			[contact.id, contact.id]
		]);
	});
});

describe("default contact of a section", () => {
	it("is set on create, changed and removed", async () => {
		const { authorization, contact } = await setup();

		const created = await send("post", SECTIONS, authorization, {
			name: "Mascota",
			type: "expense",
			defaultContactId: contact.id
		});
		const { id } = created.body as { id: string };
		const removed = await send(
			"patch",
			`${SECTIONS}/${id}`,
			authorization,
			{ defaultContactId: null }
		);
		const set = await send("patch", `${SECTIONS}/${id}`, authorization, {
			defaultContactId: contact.id
		});

		expect(created.status).toBe(201);
		expect(
			[created, removed, set].map(
				({ body }) =>
					(body as { defaultContactId: string | null })
						.defaultContactId
			)
		).toEqual([contact.id, null, contact.id]);
	});

	it("answers 404 for an unknown, foreign or deactivated contact and 422 for a bad id", async () => {
		const { userId, authorization, sections } = await setup();
		const foreign = await setup();
		const inactive = await createInactiveContact(userId);
		const path = `${SECTIONS}/${sections[0].id}`;
		const body = { name: "Mascota", type: "expense" };

		for (const defaultContactId of [
			UNKNOWN_ID,
			foreign.contact.id,
			inactive.id
		]) {
			expectError(
				await send("post", SECTIONS, authorization, {
					...body,
					defaultContactId
				}),
				404,
				"CONTACT_NOT_FOUND"
			);
			expectError(
				await send("patch", path, authorization, { defaultContactId }),
				404,
				"CONTACT_NOT_FOUND"
			);
		}
		expectValidationError(
			await send("patch", path, authorization, { defaultContactId: "x" }),
			["defaultContactId"]
		);
	});

	it("is accepted again after it was deactivated", async () => {
		const { authorization, contact, months } = await setup();
		const section = await createSection(months[0].id, {
			defaultContactId: contact.id
		});
		await deactivate(contact.id, authorization);

		const response = await send(
			"patch",
			`${SECTIONS}/${section.id}`,
			authorization,
			{ defaultContactId: contact.id, name: "Casa" }
		);

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({
			name: "Casa",
			defaultContactId: contact.id
		});
	});

	it("is copied to a new month only while it is active", async () => {
		const { userId, authorization, contact, months } = await setup();
		const inactive = await createInactiveContact(userId);
		await createSection(months[0].id, {
			name: "Y",
			defaultContactId: contact.id
		});
		await createSection(months[0].id, {
			name: "Z",
			defaultContactId: inactive.id
		});

		const response = await send("post", "/periods", authorization, {
			year: 2026,
			month: 10
		});

		const copies = await sectionsOf((response.body as { id: string }).id);
		expect(
			copies
				.map(({ name, defaultContactId }) => [name, defaultContactId])
				.sort()
		).toEqual([
			["Hogar", null],
			["Y", contact.id],
			["Z", null]
		]);
	});
});

describe("deleting a user with contacts", () => {
	it("deletes the contacts with everything that points to them", async () => {
		const { userId, months, contact } = await setup();
		const section = await createSection(months[0].id, {
			defaultContactId: contact.id
		});
		const series = await createSeries(userId, {
			debtorContactId: contact.id
		});
		const row = await createTransaction(section.id, {
			contactId: contact.id,
			seriesId: series.id
		});
		await createSplit(row.id, contact.id);
		await createAdjustment(months[0].id, contact.id);
		const admin = await setupAdmin();

		const response = await send("delete", `/admin/users/${userId}`, admin);

		expect(response.status).toBe(204);
		expect(await sectionsOf(months[0].id)).toEqual([]);
	});
});

async function setupAdmin(): Promise<string> {
	const { authorization } = await createUserWithSession({ isAdmin: true });

	return authorization;
}
