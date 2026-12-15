import { ContactSummaryOutOfRangeError } from "../../../src/contact-summaries/contact-summaries.errors";
import {
	hasLines,
	summarizeContact
} from "../../../src/contact-summaries/helpers/summarize-contact.helper";
import type { SummaryRow } from "../../../src/contact-summaries/interfaces/summary-row.interface";
import type { SummarySection } from "../../../src/contact-summaries/interfaces/summary-section.interface";

const PRICI = { id: "prici", name: "Prici", deletedAt: null };

function section(overrides: Partial<SummarySection> = {}): SummarySection {
	return {
		id: "hogar",
		name: "Hogar",
		type: "expense",
		defaultContactId: PRICI.id,
		...overrides
	};
}

function row(overrides: Partial<SummaryRow> = {}): SummaryRow {
	return {
		id: "arriendo",
		sectionId: "hogar",
		description: "Arriendo",
		amount: 1_000,
		myShare: 400,
		contactId: null,
		splitContactId: null,
		installment: null,
		items: [],
		...overrides
	};
}

function summarize(sections: SummarySection[], rows: SummaryRow[]) {
	return summarizeContact(PRICI, { sections, rows, adjustments: [] });
}

describe("summarizeContact", () => {
	it("gives the rest of a row to the default contact of its section", () => {
		expect(summarize([section()], [row()]).shared).toMatchObject({
			lines: [{ transactionId: "arriendo", amount: 600 }],
			subtotal: 600
		});
	});

	it("lets the split of the row win over the default contact", () => {
		const toAnother = row({ splitContactId: "juan" });
		const toPrici = row({ splitContactId: PRICI.id });

		expect(summarize([section()], [toAnother]).shared.lines).toEqual([]);
		expect(
			summarize([section({ defaultContactId: "juan" })], [toPrici]).total
		).toBe(600);
	});

	it.each([
		["an income section", section({ type: "income" }), row()],
		["a row without rest", section(), row({ myShare: 1_000 })],
		[
			"a section without contact",
			section({ defaultContactId: null }),
			row()
		]
	])("shares nothing of %s", (_case, ofSection, ofRow) => {
		expect(summarize([ofSection], [ofRow]).shared.lines).toEqual([]);
	});

	it("counts a row of the contact by my share, in any section, and in both groups when it applies", () => {
		const own = row({ contactId: PRICI.id });

		expect(summarize([section()], [own])).toMatchObject({
			shared: { subtotal: 600 },
			owed: { subtotal: 400 },
			total: 1_000
		});
		expect(
			summarize([section({ type: "income" })], [own]).owed.subtotal
		).toBe(400);
	});

	it("leaves out a row of the contact without share of mine", () => {
		expect(
			summarize([section()], [row({ contactId: PRICI.id, myShare: 0 })])
				.owed.lines
		).toEqual([]);
	});

	it("keeps the sign of negative amounts", () => {
		expect(
			summarize([section()], [row({ amount: -1_000, myShare: -400 })])
				.total
		).toBe(-600);
	});

	it("follows the order of the sections and then the one of the rows", () => {
		const summary = summarize(
			[section({ id: "b" }), section({ id: "a" })],
			[
				row({ id: "1", sectionId: "a" }),
				row({ id: "2", sectionId: "b" }),
				row({ id: "3", sectionId: "b" })
			]
		);

		expect(
			summary.shared.lines.map(({ transactionId }) => transactionId)
		).toEqual(["2", "3", "1"]);
	});

	it("takes only the adjustments of the contact", () => {
		const adjustment = {
			id: "x",
			contactId: PRICI.id,
			description: "Remanente",
			amount: -50,
			sortOrder: 0
		};
		const summary = summarizeContact(PRICI, {
			sections: [],
			rows: [],
			adjustments: [adjustment, { ...adjustment, contactId: "juan" }]
		});

		expect(summary.adjustments).toEqual({
			lines: [adjustment],
			subtotal: -50
		});
		expect(hasLines(summary)).toBe(true);
	});

	it("rejects a line that cannot be shown exactly", () => {
		expect(() =>
			summarize(
				[section()],
				[
					row({
						amount: Number.MAX_SAFE_INTEGER,
						myShare: -Number.MAX_SAFE_INTEGER
					})
				]
			)
		).toThrow(ContactSummaryOutOfRangeError);
	});

	it("has no lines without accounts with the contact", () => {
		expect(hasLines(summarize([section()], []))).toBe(false);
	});
});
