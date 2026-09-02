import type { MonthSummary } from "../interfaces/month-summary.interface";
import type { SectionSummary } from "../interfaces/section-summary.interface";
import type { SummaryRow } from "../interfaces/summary-row.interface";
import type { SummarySection } from "../interfaces/summary-section.interface";
import { SummaryOutOfRangeError } from "../months.errors";
import type { SectionType } from "../types/section-type.type";

const MAX_TOTAL = BigInt(Number.MAX_SAFE_INTEGER);

export function summarizeMonth(
	sections: SummarySection[],
	rows: SummaryRow[]
): MonthSummary {
	const sectionSummaries = sections.map(section =>
		summarizeSection(
			section,
			rows.filter(row => row.sectionId === section.id)
		)
	);
	const income = countedShare(sectionSummaries, "income");
	const expenses = countedShare(sectionSummaries, "expense");

	return {
		sections: sectionSummaries,
		income: toSafeNumber(income),
		expenses: toSafeNumber(expenses),
		balance: toSafeNumber(income - expenses)
	};
}

function summarizeSection(
	{ id, code, name, type, countsInTotal }: SummarySection,
	rows: SummaryRow[]
): SectionSummary {
	return {
		id,
		code,
		name,
		type,
		countsInTotal,
		total: toSafeNumber(sumOf(rows.map(row => row.amount))),
		myShare: toSafeNumber(sumOf(rows.map(row => row.myShare)))
	};
}

function countedShare(sections: SectionSummary[], type: SectionType): bigint {
	return sumOf(
		sections
			.filter(section => section.type === type && section.countsInTotal)
			.map(section => section.myShare)
	);
}

function sumOf(values: number[]): bigint {
	return values.reduce((total, value) => total + BigInt(value), 0n);
}

function toSafeNumber(total: bigint): number {
	if (total > MAX_TOTAL || total < -MAX_TOTAL)
		throw new SummaryOutOfRangeError();

	return Number(total);
}
