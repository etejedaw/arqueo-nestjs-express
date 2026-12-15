import type { Transaction } from "../../entities/transaction.entity";
import type { SeriesRowPosition } from "../interfaces/series-row-position.interface";
import type { YearMonth } from "../interfaces/year-month.interface";
import type { SeriesRowCopy } from "../types/series-row-copy.type";
import type { SeriesState } from "../types/series-state.type";

const MONTHS_PER_YEAR = 12;

export function monthsBetween(from: YearMonth, to: YearMonth): number {
	return (to.year - from.year) * MONTHS_PER_YEAR + (to.month - from.month);
}

export function installmentNumberAt(
	reference: SeriesRowPosition,
	target: YearMonth
): number | null {
	if (reference.installmentNumber === null) return null;

	return reference.installmentNumber + monthsBetween(reference, target);
}

export function exceedsInstallments(
	installmentNumber: number | null,
	installmentTotal: number | null
): boolean {
	return (
		installmentNumber !== null &&
		installmentTotal !== null &&
		installmentNumber > installmentTotal
	);
}

export function completesInstallments(
	installmentNumber: number | null,
	installmentTotal: number | null
): boolean {
	return installmentNumber !== null && installmentNumber === installmentTotal;
}

export function isCarriedInto(
	target: YearMonth,
	series: SeriesState,
	latestRowBefore: SeriesRowPosition,
	hasRowAfter: boolean
): boolean {
	const isOpen = series.endedAt === null;

	return (
		(isOpen || hasRowAfter) &&
		!exceedsInstallments(
			installmentNumberAt(latestRowBefore, target),
			series.installmentTotal
		)
	);
}

export function seriesRowCopy(
	row: Transaction,
	sectionId: string,
	installmentNumber: number | null,
	sortOrder: number
): SeriesRowCopy {
	return {
		sectionId,
		seriesId: row.seriesId,
		installmentNumber,
		description: row.description,
		amount: row.amount,
		shareType: row.shareType,
		shareValue: row.shareValue,
		sortOrder,
		notes: row.notes,
		paid: false,
		paidAt: null,
		contactId: row.contactId,
		...(row.split && { split: { contactId: row.split.contactId } })
	};
}
