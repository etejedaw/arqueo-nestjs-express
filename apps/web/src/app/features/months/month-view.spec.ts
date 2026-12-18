import { buildMonthView } from "./month-view";
import {
	rowFixture,
	sectionFixture,
	summaryFixture,
	summarySectionFixture
} from "./testing/month-fixtures";

describe("buildMonthView", () => {
	it("groups the rows under the sections of each column in the order of the summary", () => {
		const work = sectionFixture({
			id: "s-work",
			name: "Trabajo",
			type: "income"
		});
		const home = sectionFixture({ id: "s-home", name: "Hogar" });
		const bank = sectionFixture({ id: "s-bank", name: "Banco" });
		const view = buildMonthView({
			summary: summaryFixture({
				sections: [
					summarySectionFixture({ id: "s-bank", type: "expense" }),
					summarySectionFixture({ id: "s-work", type: "income" }),
					summarySectionFixture({ id: "s-home", type: "expense" })
				]
			}),
			sections: [work, home, bank],
			rows: [
				rowFixture({ id: "t-1", sectionId: "s-home" }),
				rowFixture({ id: "t-2", sectionId: "s-work" }),
				rowFixture({ id: "t-3", sectionId: "s-home" })
			]
		});

		expect(view.income.cards.map(card => card.section.name)).toEqual([
			"Trabajo"
		]);
		expect(view.expense.cards.map(card => card.section.name)).toEqual([
			"Banco",
			"Hogar"
		]);
		expect(view.expense.cards[1].rows.map(row => row.id)).toEqual([
			"t-1",
			"t-3"
		]);
		expect(view.expense.cards[0].rows).toEqual([]);
	});

	it("hands the contact names to every card", () => {
		const names = new Map([["c-prici", "Prici"]]);
		const view = buildMonthView(
			{
				summary: summaryFixture({
					sections: [summarySectionFixture()]
				}),
				sections: [sectionFixture()],
				rows: []
			},
			names
		);

		expect(view.expense.cards[0].contactNames).toBe(names);
	});
});
