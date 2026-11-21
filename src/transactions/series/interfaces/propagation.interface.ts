import type { YearMonth } from "./year-month.interface";

export interface Propagation {
	applied: YearMonth[];
	skipped: YearMonth[];
}
