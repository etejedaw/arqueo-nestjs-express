import { Expose, Type } from "class-transformer";

import { SectionSummaryResponse } from "./section-summary.response";

export class MonthSummaryResponse {
	@Expose()
	@Type(() => SectionSummaryResponse)
	readonly sections: SectionSummaryResponse[];

	@Expose() readonly income: number;
	@Expose() readonly expenses: number;
	@Expose() readonly balance: number;
	@Expose() readonly pendingExpenses: number;
	@Expose() readonly balancePercentOfIncome: number | null;
}
