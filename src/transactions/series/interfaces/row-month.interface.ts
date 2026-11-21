import type { YearMonth } from "./year-month.interface";

export interface RowMonth extends YearMonth {
	id: string;
	periodId: string;
}
