import { summarizeMonth } from "../../../src/months/helpers/summarize-month.helper";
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
	myShare = amount
): SummaryRow {
	return { sectionId: section.id, amount, myShare };
}

function sectionOf(
	section: SummarySection,
	total: number,
	myShare: number
): SummarySection & { total: number; myShare: number } {
	return { ...section, total, myShare };
}

describe("summarizeMonth", () => {
	describe("the month of the spreadsheet", () => {
		const sections = [SUELDO, HOGAR, TARJETA, SERVICIOS];
		const rows = [
			row(SUELDO, 3_278_656),
			row(HOGAR, 950_000, 475_000),
			row(TARJETA, 2_251_867),
			row(SERVICIOS, 45_990),
			row(SERVICIOS, 12_990)
		];

		it("totals every section with the amount and my share of its rows", () => {
			expect(summarizeMonth(sections, rows).sections).toEqual([
				sectionOf(SUELDO, 3_278_656, 3_278_656),
				sectionOf(HOGAR, 950_000, 475_000),
				sectionOf(TARJETA, 2_251_867, 2_251_867),
				sectionOf(SERVICIOS, 58_980, 58_980)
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
				sectionOf(SUELDO, 1_000_000, 1_000_000),
				sectionOf(REEMBOLSOS, 80_000, 80_000),
				sectionOf(HOGAR, 300_000, 300_000)
			],
			income: 1_000_000,
			expenses: 300_000,
			balance: 700_000
		});
	});

	it("answers sections without rows with zeros", () => {
		expect(summarizeMonth([SUELDO, HOGAR], [])).toEqual({
			sections: [sectionOf(SUELDO, 0, 0), sectionOf(HOGAR, 0, 0)],
			income: 0,
			expenses: 0,
			balance: 0
		});
	});

	it("answers a month without sections with an empty list and zeros", () => {
		expect(summarizeMonth([], [])).toEqual({
			sections: [],
			income: 0,
			expenses: 0,
			balance: 0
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
				sectionOf(SUELDO, 380_000, 440_000),
				sectionOf(HOGAR, -15_001, -7_501)
			],
			income: 440_000,
			expenses: -7_501,
			balance: 447_501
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
			balance: -150_000
		});
	});

	it("takes the share of a row with items as it comes, apart from its amount", () => {
		const summary = summarizeMonth(
			[HOGAR],
			[row(HOGAR, 91_980, 22_995), row(HOGAR, 30_000, 30_000)]
		);

		expect(summary).toEqual({
			sections: [sectionOf(HOGAR, 121_980, 52_995)],
			income: 0,
			expenses: 52_995,
			balance: -52_995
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

			expect(summary).toEqual({
				sections: [
					sectionOf(SUELDO, 0, sign * (MAX - 1)),
					sectionOf(HOGAR, 0, -sign)
				],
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
