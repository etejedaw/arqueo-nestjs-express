import { MAX_MONTH, MAX_YEAR, MIN_MONTH, MIN_YEAR } from "../periods.constants";

export function isValidPeriod(year: number, month: number): boolean {
	return (
		Number.isInteger(year) &&
		Number.isInteger(month) &&
		year >= MIN_YEAR &&
		year <= MAX_YEAR &&
		month >= MIN_MONTH &&
		month <= MAX_MONTH
	);
}
