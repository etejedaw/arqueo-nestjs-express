import { rowFixture, sectionFixture } from "../../testing/month-fixtures";
import { type RowEditorData } from "./row-editor.model";
import { createBody, initialRowModel, updateBody } from "./row-form";

const home = sectionFixture({ recurringByDefault: true, shareValue: 50 });
const personal = sectionFixture({ id: "s-personal", name: "Personales" });
const work = sectionFixture({ id: "s-work", name: "Trabajo", type: "income" });

function data(extra: Partial<RowEditorData> = {}): RowEditorData {
	return {
		month: { year: 2026, month: 12 },
		sections: [work, home, personal],
		row: null,
		sectionId: null,
		...extra
	};
}

describe("row form", () => {
	it("starts a new row in the first expense section with its repetition", () => {
		const model = initialRowModel(data());

		expect(model.sectionId).toBe("s-home");
		expect(model.repeat).toBe("monthly");
		expect(model.shareMode).toBe("section");
	});

	it("starts in the section it was opened from", () => {
		expect(
			initialRowModel(data({ sectionId: "s-personal" }))
		).toMatchObject({
			sectionId: "s-personal",
			repeat: "once"
		});
	});

	it("fills the form with the row being edited", () => {
		const model = initialRowModel(
			data({
				row: rowFixture({
					shareType: "fixed",
					shareValue: 200000,
					notes: "Depto"
				})
			})
		);

		expect(model).toMatchObject({
			amount: "650.000",
			description: "Arriendo",
			shareMode: "fixed",
			shareValue: "200000",
			notes: "Depto"
		});
	});

	it("creates a row that does not repeat, with the default share", () => {
		const model = {
			...initialRowModel(data({ sectionId: "s-personal" })),
			amount: "$ 15.000",
			description: "  Peluquería "
		};

		expect(createBody(model)).toEqual({
			sectionId: "s-personal",
			description: "Peluquería",
			amount: 15000,
			recurring: false
		});
	});

	it("creates installments with an explicit share and notes", () => {
		const model = {
			...initialRowModel(data()),
			amount: "510000",
			description: "Ripley",
			shareMode: "percent" as const,
			shareValue: "30",
			repeat: "installments" as const,
			installmentNumber: "3",
			installmentTotal: "8",
			notes: "Sin interés"
		};

		expect(createBody(model)).toEqual({
			sectionId: "s-home",
			description: "Ripley",
			amount: 510000,
			shareType: "percent",
			shareValue: 30,
			notes: "Sin interés",
			installment: { number: 3, total: 8 }
		});
	});

	it("sends only what changed, so the following months only get those fields", () => {
		const row = rowFixture({ notes: "Depto" });
		const model = {
			...initialRowModel(data({ row })),
			amount: "700.000",
			notes: ""
		};

		expect(updateBody(model, row)).toEqual({ amount: 700000, notes: null });
		expect(updateBody(initialRowModel(data({ row })), row)).toEqual({});
	});

	it("sends the contacts and the debtor only when they changed", () => {
		const row = rowFixture({
			contactId: "c-prici",
			splitContactId: "c-juan",
			debtor: { contactId: "c-prici", amount: 210000, sectionId: null }
		});
		const model = initialRowModel(data({ row }));

		expect(model).toMatchObject({
			hasDebtor: true,
			debtorAmount: "210.000",
			debtorSectionId: ""
		});
		expect(updateBody(model, row)).toEqual({});
		expect(
			updateBody(
				{
					...model,
					contactId: "",
					splitContactId: "",
					debtorAmount: "200.000",
					debtorSectionId: "s-work"
				},
				row
			)
		).toEqual({
			contactId: null,
			splitContactId: null,
			debtor: {
				contactId: "c-prici",
				amount: 200000,
				sectionId: "s-work"
			}
		});
	});

	it("suggests the only income section for what a debtor pays back", () => {
		expect(initialRowModel(data()).debtorSectionId).toBe("s-work");
		expect(
			initialRowModel(
				data({ sections: [work, { ...work, id: "s-others" }] })
			).debtorSectionId
		).toBe("");
	});

	it("moves the share back to the section's and stops the series", () => {
		const row = rowFixture({ shareType: "percent", shareValue: 30 });
		const model = {
			...initialRowModel(data({ row })),
			shareMode: "section" as const,
			stopRepeating: true
		};

		expect(updateBody(model, row)).toEqual({
			shareType: null,
			shareValue: null,
			recurring: false
		});
	});

	it("never sends the amount of a row whose amount comes from its items", () => {
		const row = rowFixture({
			items: [
				{
					id: "i1",
					description: "Jumbo",
					amount: 650000,
					shareType: null,
					shareValue: null,
					myShare: 650000,
					date: "2026-12-08"
				}
			]
		});
		const model = { ...initialRowModel(data({ row })), amount: "1" };

		expect(updateBody(model, row)).toEqual({});
	});
});
