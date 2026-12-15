import { Expose, Type } from "class-transformer";

import { SummaryInstallmentResponse } from "./summary-installment.response";
import { SummaryLineItemResponse } from "./summary-line-item.response";

export class SummaryLineResponse {
	@Expose() readonly transactionId: string;
	@Expose() readonly sectionId: string;
	@Expose() readonly sectionName: string;
	@Expose() readonly description: string;
	@Expose() readonly amount: number;

	@Expose()
	@Type(() => SummaryInstallmentResponse)
	readonly installment: SummaryInstallmentResponse | null;

	@Expose()
	@Type(() => SummaryLineItemResponse)
	readonly items: SummaryLineItemResponse[];
}
