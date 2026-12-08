import { summarizeMonth } from "../../../src/months/helpers/summarize-month.helper";
import type { SectionSummary } from "../../../src/months/interfaces/section-summary.interface";
import type { SummaryRow } from "../../../src/months/interfaces/summary-row.interface";
import type { SummarySection } from "../../../src/months/interfaces/summary-section.interface";
import { SummaryOutOfRangeError } from "../../../src/months/months.errors";

const MAX = Number.MAX_SAFE_INTEGER;

const SUELDO: SummarySection = {
	id: "0a1b2c3d-4e5f-4061-8728-394a5b6c7d8e",
	code: "sueldo",
	name: "Sueldo",
	type: "income",
	countsInTotal: true
};
const HOGAR: SummarySection = {
	id: "1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b",
	code: "hogar",
	name: "Hogar",
	type: "expense",
	countsInTotal: true
};
const TARJETA: SummarySection = {
	id: "2c3d4e5f-6071-4829-9bac-1d2e3f4a5b6c",
	code: "tarjeta",
	name: "Tarjeta",
	type: "expense",
	countsInTotal: true
};
const SERVICIOS: SummarySection = {
	id: "3d4e5f60-7182-493a-acbd-2e3f4a5b6c7d",
	code: "servicios",
	name: "Servicios",
	type: "expense",
	countsInTotal: false
};
const REEMBOLSOS: SummarySection = {
	id: "4e5f6071-8293-4a4b-bdce-3f4a5b6c7d8e",
	code: "reembolsos",
	name: "Reembolsos",
	type: "income",
	countsInTotal: false
};

function row(
	section: SummarySection,
	amount: number,
	myShare = amount,
	paid = false
): SummaryRow {
	return { sectionId: section.id, amount, myShare, paid };
}

function sectionOf(
	section: SummarySection,
	total: number,
	myShare: number,
	extra: Partial<SectionSummary> = {}
): SectionSummary {
	return {
		...section,
		total,
		myShare,
		rowCount: 0,
		paidCount: 0,
		percentOfIncome: null,
		...extra
	};
}

describe("summarizeMonth", () => {
	describe("the month of the spreadsheet", () => {
		const sections = [SUELDO, HOGAR, TARJETA, SERVICIOS];
		const rows = [
			row(SUELDO, 3_278_656, 3_278_656, true),
			row(HOGAR, 950_000, 475_000),
			row(TARJETA, 2_251_867),
			row(SERVICIOS, 45_990, 45_990, true),
			row(SERVICIOS, 12_990)
		];

		it("totals every section with the amount and my share of its rows", () => {
			expect(summarizeMonth(sections, rows).sections).toEqual([
				sectionOf(SUELDO, 3_278_656, 3_278_656, {
					rowCount: 1,
					paidCount: 1,
					percentOfIncome: 100
				}),
				sectionOf(HOGAR, 950_000, 475_000, {
					rowCount: 1,
					percentOfIncome: 14.5
				}),
				sectionOf(TARJETA, 2_251_867, 2_251_867, {
					rowCount: 1,
					percentOfIncome: 68.7
				}),
				sectionOf(SERVICIOS, 58_980, 58_980, {
					rowCount: 2,
					paidCount: 1,
					percentOfIncome: 1.8
				})
			]);
		});

		it("counts only my share and leaves out the expenses that do not count in the total", () => {
			const summary = summarizeMonth(sections, rows);

			expect(summary).toMatchObject({
				income: 3_278_656,
				expenses: 2_726_867,
				balance: 551_789
			});
		});

		it("answers what is pending and the balance as a percent of the income", () => {
			const summary = summarizeMonth(sections, rows);

			expect(summary).toMatchObject({
				pendingExpenses: 2_726_867,
				balancePercentOfIncome: 16.8
			});
		});
	});

	it("leaves out the income of a section that does not count in the total", () => {
		const summary = summarizeMonth(
			[SUELDO, REEMBOLSOS, HOGAR],
			[
				row(SUELDO, 1_000_000),
				row(REEMBOLSOS, 80_000),
				row(HOGAR, 300_000)
			]
		);

		expect(summary).toEqual({
			sections: [
				sectionOf(SUELDO, 1_000_000, 1_000_000, {
					rowCount: 1,
					percentOfIncome: 100
				}),
				sectionOf(REEMBOLSOS, 80_000, 80_000, {
					rowCount: 1,
					percentOfIncome: 8
				}),
				sectionOf(HOGAR, 300_000, 300_000, {
					rowCount: 1,
					percentOfIncome: 30
				})
			],
			income: 1_000_000,
			expenses: 300_000,
			balance: 700_000,
			pendingExpenses: 300_000,
			balancePercentOfIncome: 70
		});
	});

	it("answers sections without rows with zeros", () => {
		expect(summarizeMonth([SUELDO, HOGAR], [])).toEqual({
			sections: [sectionOf(SUELDO, 0, 0), sectionOf(HOGAR, 0, 0)],
			income: 0,
			expenses: 0,
			balance: 0,
			pendingExpenses: 0,
			balancePercentOfIncome: null
		});
	});

	it("answers a month without sections with an empty list and zeros", () => {
		expect(summarizeMonth([], [])).toEqual({
			sections: [],
			income: 0,
			expenses: 0,
			balance: 0,
			pendingExpenses: 0,
			balancePercentOfIncome: null
		});
	});

	it("adds negative amounts and shares with their sign", () => {
		const summary = summarizeMonth(
			[SUELDO, HOGAR],
			[
				row(SUELDO, 500_000),
				row(SUELDO, -120_000, -60_000),
				row(HOGAR, -25_001, -12_501),
				row(HOGAR, 10_000, 5_000)
			]
		);

		expect(summary).toEqual({
			sections: [
				sectionOf(SUELDO, 380_000, 440_000, {
					rowCount: 2,
					percentOfIncome: 100
				}),
				sectionOf(HOGAR, -15_001, -7_501, {
					rowCount: 2,
					percentOfIncome: -1.7
				})
			],
			income: 440_000,
			expenses: -7_501,
			balance: 447_501,
			pendingExpenses: -7_501,
			balancePercentOfIncome: 101.7
		});
	});

	it("answers a negative balance when expenses exceed income", () => {
		const summary = summarizeMonth(
			[SUELDO, HOGAR],
			[row(SUELDO, 100_000), row(HOGAR, 250_000)]
		);

		expect(summary).toMatchObject({
			income: 100_000,
			expenses: 250_000,
			balance: -150_000,
			balancePercentOfIncome: -150
		});
	});

	it("takes the share of a row with items as it comes, apart from its amount", () => {
		const summary = summarizeMonth(
			[SUELDO, HOGAR],
			[
				row(SUELDO, 1_000_000),
				row(HOGAR, 91_980, 22_995),
				row(HOGAR, 30_000, 30_000)
			]
		);

		expect(summary).toEqual({
			sections: [
				sectionOf(SUELDO, 1_000_000, 1_000_000, {
					rowCount: 1,
					percentOfIncome: 100
				}),
				sectionOf(HOGAR, 121_980, 52_995, {
					rowCount: 2,
					percentOfIncome: 5.3
				})
			],
			income: 1_000_000,
			expenses: 52_995,
			balance: 947_005,
			pendingExpenses: 52_995,
			balancePercentOfIncome: 94.7
		});
	});

	it("counts a row with items once, whatever the number of its items", () => {
		const rowWithItems = {
			...row(HOGAR, 91_980, 22_995, true),
			items: [{ amount: 1 }, { amount: 2 }, { amount: 3 }]
		} as SummaryRow;

		const summary = summarizeMonth([HOGAR], [rowWithItems, row(HOGAR, 1)]);

		expect(summary.sections[0]).toMatchObject({
			rowCount: 2,
			paidCount: 1
		});
	});

	it("keeps the order of the sections it receives, whatever the order of the rows", () => {
		const summary = summarizeMonth(
			[TARJETA, SERVICIOS, SUELDO, HOGAR],
			[row(HOGAR, 1), row(SUELDO, 2), row(TARJETA, 3), row(SERVICIOS, 4)]
		);

		expect(summary.sections.map(({ code }) => code)).toEqual([
			"tarjeta",
			"servicios",
			"sueldo",
			"hogar"
		]);
	});

	it("ignores any other field of the sections it receives", () => {
		const summary = summarizeMonth(
			[{ ...HOGAR, sortOrder: 3, shareValue: 50 } as SummarySection],
			[]
		);

		expect(summary.sections).toEqual([sectionOf(HOGAR, 0, 0)]);
	});

	describe("paid rows", () => {
		it("counts the paid rows of each section apart from the unpaid ones", () => {
			const summary = summarizeMonth(
				[HOGAR, TARJETA],
				[
					row(HOGAR, 10, 10, true),
					row(HOGAR, 20, 20, true),
					row(HOGAR, 30),
					row(TARJETA, 40)
				]
			);

			expect(
				summary.sections.map(({ rowCount, paidCount }) => [
					rowCount,
					paidCount
				])
			).toEqual([
				[3, 2],
				[1, 0]
			]);
		});

		it("counts every row as paid when all of them are", () => {
			const summary = summarizeMonth(
				[HOGAR],
				[row(HOGAR, 10, 10, true), row(HOGAR, 20, 20, true)]
			);

			expect(summary.sections[0]).toMatchObject({
				rowCount: 2,
				paidCount: 2
			});
			expect(summary.pendingExpenses).toBe(0);
		});
	});

	describe("pending expenses", () => {
		it("adds my share of the unpaid rows of the expense sections that count in the total", () => {
			const summary = summarizeMonth(
				[SUELDO, REEMBOLSOS, HOGAR, TARJETA, SERVICIOS],
				[
					row(SUELDO, 1_000_000),
					row(REEMBOLSOS, 80_000),
					row(SERVICIOS, 5_000),
					row(HOGAR, 300_000, 150_000, true),
					row(HOGAR, 200_000, 100_000),
					row(TARJETA, 50_000)
				]
			);

			expect(summary.pendingExpenses).toBe(150_000);
		});

		it("takes my share of the row and not its amount", () => {
			const summary = summarizeMonth(
				[HOGAR],
				[row(HOGAR, 91_980, 22_995)]
			);

			expect(summary.pendingExpenses).toBe(22_995);
		});

		it("adds the negative shares with their sign", () => {
			const summary = summarizeMonth(
				[HOGAR],
				[row(HOGAR, -40_000, -20_000), row(HOGAR, 30_000)]
			);

			expect(summary.pendingExpenses).toBe(10_000);
		});

		it("is zero without unpaid rows in the expenses that count in the total", () => {
			const summary = summarizeMonth(
				[SUELDO, HOGAR, SERVICIOS],
				[
					row(SUELDO, 1_000),
					row(HOGAR, 500, 500, true),
					row(SERVICIOS, 700)
				]
			);

			expect(summary.pendingExpenses).toBe(0);
		});

		it("does not take the income that counts in the total", () => {
			const summary = summarizeMonth([SUELDO], [row(SUELDO, 1_000)]);

			expect(summary.pendingExpenses).toBe(0);
		});
	});

	describe("percent of the income", () => {
		const income = row(SUELDO, 4_000);

		it.each([
			["below the half", 729, 18.2],
			["exactly at the half", 730, 18.3],
			["above the half", 731, 18.3]
		])("rounds a share %s up to one decimal", (_, myShare, expected) => {
			const summary = summarizeMonth(
				[SUELDO, SERVICIOS],
				[income, row(SERVICIOS, myShare)]
			);

			expect(summary.sections[1].percentOfIncome).toBe(expected);
		});

		it.each([
			["below the half", -729, -18.2],
			["exactly at the half", -730, -18.3],
			["above the half", -731, -18.3]
		])(
			"rounds a negative share %s away from zero",
			(_, myShare, expected) => {
				const summary = summarizeMonth(
					[SUELDO, SERVICIOS],
					[income, row(SERVICIOS, myShare)]
				);

				expect(summary.sections[1].percentOfIncome).toBe(expected);
			}
		);

		it("answers zero for a share too small to reach a tenth", () => {
			const summary = summarizeMonth(
				[SUELDO, SERVICIOS],
				[income, row(SERVICIOS, -1)]
			);

			expect(summary.sections[1].percentOfIncome).toBe(0);
			expect(Object.is(summary.sections[1].percentOfIncome, -0)).toBe(
				false
			);
		});

		it("answers a share above the income as more than a hundred", () => {
			const summary = summarizeMonth(
				[SUELDO, SERVICIOS],
				[income, row(SERVICIOS, 10_000)]
			);

			expect(summary.sections[1].percentOfIncome).toBe(250);
		});

		it("answers it for the sections that do not count in the total, income ones included", () => {
			const summary = summarizeMonth(
				[SUELDO, REEMBOLSOS, SERVICIOS],
				[income, row(REEMBOLSOS, 1_000), row(SERVICIOS, 2_000)]
			);

			expect(
				summary.sections.map(({ percentOfIncome }) => percentOfIncome)
			).toEqual([100, 25, 50]);
		});

		it("answers zero for a section without rows when the income is positive", () => {
			const summary = summarizeMonth([SUELDO, HOGAR], [income]);

			expect(summary.sections[1].percentOfIncome).toBe(0);
		});

		it.each([
			["above the half", 3_269, 18.3],
			["exactly at the half", 3_270, 18.3],
			["below the half", 3_271, 18.2]
		])(
			"rounds a positive balance %s up to one decimal",
			(_, expenses, expected) => {
				const summary = summarizeMonth(
					[SUELDO, HOGAR],
					[income, row(HOGAR, expenses)]
				);

				expect(summary.balancePercentOfIncome).toBe(expected);
			}
		);

		it.each([
			["below the half", 4_729, -18.2],
			["exactly at the half", 4_730, -18.3],
			["above the half", 4_731, -18.3]
		])(
			"rounds a negative balance %s away from zero",
			(_, expenses, expected) => {
				const summary = summarizeMonth(
					[SUELDO, HOGAR],
					[income, row(HOGAR, expenses)]
				);

				expect(summary.balancePercentOfIncome).toBe(expected);
			}
		);

		it("answers null for every percent when the income is zero", () => {
			const summary = summarizeMonth(
				[SUELDO, HOGAR, SERVICIOS, REEMBOLSOS],
				[row(HOGAR, 1_000), row(SERVICIOS, 500), row(REEMBOLSOS, 80)]
			);

			expect(summary.income).toBe(0);
			expect(
				summary.sections.map(({ percentOfIncome }) => percentOfIncome)
			).toEqual([null, null, null, null]);
			expect(summary.balancePercentOfIncome).toBeNull();
		});

		it("answers null for every percent when the income is negative", () => {
			const summary = summarizeMonth(
				[SUELDO, HOGAR],
				[row(SUELDO, -500), row(HOGAR, 1_000)]
			);

			expect(summary.income).toBe(-500);
			expect(
				summary.sections.map(({ percentOfIncome }) => percentOfIncome)
			).toEqual([null, null]);
			expect(summary.balancePercentOfIncome).toBeNull();
		});

		it("answers a percent as soon as the income is one peso", () => {
			const summary = summarizeMonth(
				[SUELDO, HOGAR],
				[row(SUELDO, 1), row(HOGAR, 1)]
			);

			expect(summary.sections[1].percentOfIncome).toBe(100);
			expect(summary.balancePercentOfIncome).toBe(0);
		});
	});

	describe("range", () => {
		it.each([
			["above", 1],
			["below", -1]
		])(
			"accepts the total of a section exactly at the limit %s zero",
			(_, sign) => {
				const summary = summarizeMonth(
					[SERVICIOS],
					[
						row(SERVICIOS, sign * (MAX - 1), 0),
						row(SERVICIOS, sign, 0)
					]
				);

				expect(summary.sections[0].total).toBe(sign * MAX);
			}
		);

		it.each([
			["above", 1],
			["below", -1]
		])(
			"rejects the total of a section one past the limit %s zero",
			(_, sign) => {
				expect(() =>
					summarizeMonth(
						[SERVICIOS],
						[row(SERVICIOS, sign * MAX, 0), row(SERVICIOS, sign, 0)]
					)
				).toThrow(SummaryOutOfRangeError);
			}
		);

		it.each([
			["above", 1],
			["below", -1]
		])(
			"accepts my share of a section exactly at the limit %s zero",
			(_, sign) => {
				const summary = summarizeMonth(
					[SERVICIOS],
					[
						row(SERVICIOS, 0, sign * (MAX - 1)),
						row(SERVICIOS, 0, sign)
					]
				);

				expect(summary.sections[0].myShare).toBe(sign * MAX);
			}
		);

		it.each([
			["above", 1],
			["below", -1]
		])(
			"rejects my share of a section one past the limit %s zero",
			(_, sign) => {
				expect(() =>
					summarizeMonth(
						[SERVICIOS],
						[row(SERVICIOS, 0, sign * MAX), row(SERVICIOS, 0, sign)]
					)
				).toThrow(SummaryOutOfRangeError);
			}
		);

		it.each([
			["above", 1],
			["below", -1]
		])("accepts income exactly at the limit %s zero", (_, sign) => {
			const reembolsos = { ...REEMBOLSOS, countsInTotal: true };
			const summary = summarizeMonth(
				[SUELDO, reembolsos],
				[row(SUELDO, 0, sign * (MAX - 1)), row(reembolsos, 0, sign)]
			);

			expect(summary).toMatchObject({
				income: sign * MAX,
				expenses: 0,
				balance: sign * MAX
			});
		});

		it.each([
			["above", 1],
			["below", -1]
		])("rejects income one past the limit %s zero", (_, sign) => {
			const reembolsos = { ...REEMBOLSOS, countsInTotal: true };

			expect(() =>
				summarizeMonth(
					[SUELDO, reembolsos, HOGAR],
					[
						row(SUELDO, 0, sign * MAX),
						row(reembolsos, 0, sign),
						row(HOGAR, 0, sign)
					]
				)
			).toThrow(SummaryOutOfRangeError);
		});

		it.each([
			["above", 1],
			["below", -1]
		])("accepts expenses exactly at the limit %s zero", (_, sign) => {
			const summary = summarizeMonth(
				[SUELDO, HOGAR, TARJETA],
				[
					row(SUELDO, 0, sign * MAX),
					row(HOGAR, 0, sign * (MAX - 1)),
					row(TARJETA, 0, sign)
				]
			);

			expect(summary).toMatchObject({
				income: sign * MAX,
				expenses: sign * MAX,
				balance: 0
			});
		});

		it.each([
			["above", 1],
			["below", -1]
		])("rejects expenses one past the limit %s zero", (_, sign) => {
			expect(() =>
				summarizeMonth(
					[SUELDO, HOGAR, TARJETA],
					[
						row(SUELDO, 0, sign * MAX),
						row(HOGAR, 0, sign * MAX),
						row(TARJETA, 0, sign)
					]
				)
			).toThrow(SummaryOutOfRangeError);
		});

		it.each([
			["above", 1],
			["below", -1]
		])("accepts a balance exactly at the limit %s zero", (_, sign) => {
			const summary = summarizeMonth(
				[SUELDO, HOGAR],
				[row(SUELDO, 0, sign * (MAX - 1)), row(HOGAR, 0, -sign)]
			);

			expect(summary).toMatchObject({
				income: sign * (MAX - 1),
				expenses: -sign,
				balance: sign * MAX
			});
		});

		it.each([
			["above", 1],
			["below", -1]
		])("rejects a balance one past the limit %s zero", (_, sign) => {
			expect(() =>
				summarizeMonth(
					[SUELDO, HOGAR],
					[row(SUELDO, 0, sign * MAX), row(HOGAR, 0, -sign)]
				)
			).toThrow(SummaryOutOfRangeError);
		});

		it("rejects a balance out of range made of income and expenses within range", () => {
			expect(() =>
				summarizeMonth(
					[SUELDO, HOGAR],
					[row(SUELDO, 0, MAX), row(HOGAR, 0, -MAX)]
				)
			).toThrow(SummaryOutOfRangeError);
		});

		it.each([
			["above", 1],
			["below", -1]
		])(
			"accepts pending expenses exactly at the limit %s zero",
			(_, sign) => {
				const summary = summarizeMonth(
					[HOGAR],
					[row(HOGAR, 0, sign * (MAX - 1)), row(HOGAR, 0, sign)]
				);

				expect(summary.pendingExpenses).toBe(sign * MAX);
			}
		);

		it.each([
			["above", 1],
			["below", -1]
		])(
			"rejects pending expenses one past the limit %s zero when the expenses are within it",
			(_, sign) => {
				expect(() =>
					summarizeMonth(
						[HOGAR],
						[
							row(HOGAR, 0, sign * MAX),
							row(HOGAR, 0, sign),
							row(HOGAR, 0, -sign, true)
						]
					)
				).toThrow(SummaryOutOfRangeError);
			}
		);

		it("does not count the paid rows or the sections out of the total in the limit of the pending expenses", () => {
			const summary = summarizeMonth(
				[HOGAR, SERVICIOS],
				[
					row(HOGAR, 0, MAX - 1, true),
					row(HOGAR, 0, 1),
					row(SERVICIOS, 0, MAX)
				]
			);

			expect(summary.pendingExpenses).toBe(1);
		});

		it("accepts a section out of the total whose share would push the totals past the limit", () => {
			const summary = summarizeMonth(
				[SUELDO, SERVICIOS],
				[row(SUELDO, MAX), row(SERVICIOS, MAX)]
			);

			expect(summary).toMatchObject({
				income: MAX,
				expenses: 0,
				balance: MAX
			});
		});

		it("adds exactly beyond the precision of a number before checking the limit", () => {
			const summary = summarizeMonth(
				[SERVICIOS],
				[
					row(SERVICIOS, MAX, 0),
					row(SERVICIOS, 2, 0),
					row(SERVICIOS, -MAX, 0),
					row(SERVICIOS, -1, 0)
				]
			);

			expect(summary.sections[0].total).toBe(1);
		});
	});
});
