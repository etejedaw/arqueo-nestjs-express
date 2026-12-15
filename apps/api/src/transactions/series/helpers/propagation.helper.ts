import type { Propagation } from "../interfaces/propagation.interface";
import type { YearMonth } from "../interfaces/year-month.interface";
import { monthsBetween } from "./series-generation.helper";

export function emptyPropagation(): Propagation {
	return { applied: [], skipped: [] };
}

export function chronologically(first: YearMonth, second: YearMonth): number {
	return monthsBetween(second, first);
}

export function mergePropagations(...propagations: Propagation[]): Propagation {
	const skipped = distinctMonths(
		propagations.flatMap(propagation => propagation.skipped)
	);
	const applied = distinctMonths(
		propagations.flatMap(propagation => propagation.applied)
	).filter(month => !skipped.some(other => isSameMonth(month, other)));

	return { applied, skipped };
}

function distinctMonths(months: YearMonth[]): YearMonth[] {
	return months
		.filter(
			(month, index) =>
				months.findIndex(other => isSameMonth(month, other)) === index
		)
		.sort(chronologically);
}

function isSameMonth(first: YearMonth, second: YearMonth): boolean {
	return monthsBetween(first, second) === 0;
}
