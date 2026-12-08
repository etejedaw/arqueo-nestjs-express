import type { MonthSummary } from "../interfaces/month-summary.interface";
import type { SectionSummary } from "../interfaces/section-summary.interface";
import type { SummaryRow } from "../interfaces/summary-row.interface";
import type { SummarySection } from "../interfaces/summary-section.interface";
import { SummaryOutOfRangeError } from "../months.errors";
import type { SectionType } from "../types/section-type.type";

const MAX_TOTAL = BigInt(Number.MAX_SAFE_INTEGER);
const TENTHS_OF_PERCENT = 1000n;
const TENTHS_PER_PERCENT = 10;

export function summarizeMonth(
	sections: SummarySection[],
	rows: SummaryRow[]
): MonthSummary {
	const sectionTotals = sections.map(section => {
		const sectionRows = rows.filter(row => row.sectionId === section.id);

		return {
			section,
			rows: sectionRows,
			myShare: sumOf(sectionRows.map(row => row.myShare))
		};
	});
	const income = countedShare(sectionTotals, "income");
	const expenses = countedShare(sectionTotals, "expense");
	const balance = income - expenses;
	const pendingExpenses = sumOf(
		sectionTotals
			.filter(({ section }) => isCounted(section, "expense"))
			.flatMap(({ rows: sectionRows }) => sectionRows)
			.filter(row => !row.paid)
			.map(row => row.myShare)
	);

	return {
		sections: sectionTotals.map(({ section, rows: sectionRows, myShare }) =>
			summarizeSection(section, sectionRows, myShare, income)
		),
		income: toSafeNumber(income),
		expenses: toSafeNumber(expenses),
		balance: toSafeNumber(balance),
		pendingExpenses: toSafeNumber(pendingExpenses),
		balancePercentOfIncome: percentOfIncome(balance, income)
	};
}

function summarizeSection(
	{ id, code, name, type, countsInTotal }: SummarySection,
	rows: SummaryRow[],
	myShare: bigint,
	income: bigint
): SectionSummary {
	return {
		id,
		code,
		name,
		type,
		countsInTotal,
		total: toSafeNumber(sumOf(rows.map(row => row.amount))),
		myShare: toSafeNumber(myShare),
		rowCount: rows.length,
		paidCount: rows.filter(row => row.paid).length,
		percentOfIncome: percentOfIncome(myShare, income)
	};
}

function isCounted(section: SummarySection, type: SectionType): boolean {
	return section.type === type && section.countsInTotal;
}

function countedShare(
	sectionTotals: { section: SummarySection; myShare: bigint }[],
	type: SectionType
): bigint {
	return sectionTotals
		.filter(({ section }) => isCounted(section, type))
		.reduce((total, { myShare }) => total + myShare, 0n);
}

function percentOfIncome(value: bigint, income: bigint): number | null {
	if (income <= 0n) return null;

	return (
		Number(divideRoundingAwayFromZero(value * TENTHS_OF_PERCENT, income)) /
		TENTHS_PER_PERCENT
	);
}

function divideRoundingAwayFromZero(dividend: bigint, divisor: bigint): bigint {
	const quotient = dividend / divisor;
	const remainder = dividend % divisor;
	if (absoluteValue(remainder) * 2n < divisor) return quotient;

	return dividend < 0n ? quotient - 1n : quotient + 1n;
}

function absoluteValue(value: bigint): bigint {
	return value < 0n ? -value : value;
}

function sumOf(values: number[]): bigint {
	return values.reduce((total, value) => total + BigInt(value), 0n);
}

function toSafeNumber(total: bigint): number {
	if (total > MAX_TOTAL || total < -MAX_TOTAL)
		throw new SummaryOutOfRangeError();

	return Number(total);
}
