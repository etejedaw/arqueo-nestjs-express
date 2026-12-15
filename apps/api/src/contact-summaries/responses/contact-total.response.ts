import { Expose, Type } from "class-transformer";

import { SummaryContactResponse } from "./summary-contact.response";

export class ContactTotalResponse {
	@Expose()
	@Type(() => SummaryContactResponse)
	readonly contact: SummaryContactResponse;

	@Expose() readonly total: number;
}
