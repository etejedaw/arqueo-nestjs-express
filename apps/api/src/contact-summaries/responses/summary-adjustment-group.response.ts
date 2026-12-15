import { Expose, Type } from "class-transformer";

import { SummaryAdjustmentResponse } from "./summary-adjustment.response";

export class SummaryAdjustmentGroupResponse {
	@Expose()
	@Type(() => SummaryAdjustmentResponse)
	readonly lines: SummaryAdjustmentResponse[];

	@Expose() readonly subtotal: number;
}
