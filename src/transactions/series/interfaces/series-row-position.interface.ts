import type { YearMonth } from "./year-month.interface";

export interface SeriesRowPosition extends YearMonth {
	installmentNumber: number | null;
}
