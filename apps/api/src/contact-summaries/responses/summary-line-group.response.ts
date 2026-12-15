import { Expose, Type } from "class-transformer";

import { SummaryLineResponse } from "./summary-line.response";

export class SummaryLineGroupResponse {
	@Expose()
	@Type(() => SummaryLineResponse)
	readonly lines: SummaryLineResponse[];

	@Expose() readonly subtotal: number;
}
