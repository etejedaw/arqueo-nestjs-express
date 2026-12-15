import { Expose, Type } from "class-transformer";

import { SummaryAdjustmentGroupResponse } from "./summary-adjustment-group.response";
import { SummaryContactResponse } from "./summary-contact.response";
import { SummaryLineGroupResponse } from "./summary-line-group.response";

export class ContactSummaryResponse {
	@Expose()
	@Type(() => SummaryContactResponse)
	readonly contact: SummaryContactResponse;

	@Expose()
	@Type(() => SummaryLineGroupResponse)
	readonly shared: SummaryLineGroupResponse;

	@Expose()
	@Type(() => SummaryLineGroupResponse)
	readonly owed: SummaryLineGroupResponse;

	@Expose()
	@Type(() => SummaryAdjustmentGroupResponse)
	readonly adjustments: SummaryAdjustmentGroupResponse;

	@Expose() readonly total: number;
}
