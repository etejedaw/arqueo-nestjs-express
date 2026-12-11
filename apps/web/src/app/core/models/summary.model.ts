import { type Section } from "./section.model";

export interface SummarySection extends Pick<
	Section,
	"id" | "code" | "name" | "type" | "countsInTotal"
> {
	total: number;
	myShare: number;
	rowCount: number;
	paidCount: number;
	percentOfIncome: number | null;
}

export interface MonthSummary {
	sections: SummarySection[];
	income: number;
	expenses: number;
	balance: number;
	pendingExpenses: number;
	balancePercentOfIncome: number | null;
}
