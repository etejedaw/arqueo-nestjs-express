import { Expose, Type } from "class-transformer";

import { YearMonthResponse } from "./year-month.response";

export class PropagationResponse {
	@Expose()
	@Type(() => YearMonthResponse)
	readonly applied: YearMonthResponse[];

	@Expose()
	@Type(() => YearMonthResponse)
	readonly skipped: YearMonthResponse[];
}
