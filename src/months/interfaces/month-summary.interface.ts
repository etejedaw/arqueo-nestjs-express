import type { SectionSummary } from "./section-summary.interface";

export interface MonthSummary {
	sections: SectionSummary[];
	income: number;
	expenses: number;
	balance: number;
}
