import { Expose } from "class-transformer";

import type { SectionType } from "../types/section-type.type";

export class SectionSummaryResponse {
	@Expose() readonly id: string;
	@Expose() readonly code: string;
	@Expose() readonly name: string;
	@Expose() readonly type: SectionType;
	@Expose() readonly countsInTotal: boolean;
	@Expose() readonly total: number;
	@Expose() readonly myShare: number;
	@Expose() readonly rowCount: number;
	@Expose() readonly paidCount: number;
	@Expose() readonly percentOfIncome: number | null;
}
