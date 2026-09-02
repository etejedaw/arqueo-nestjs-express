import { HttpStatus } from "@nestjs/common";

import { DomainError } from "../common/errors/domain.error";
import { createErrorsFilter } from "../common/filters/create-errors-filter";

export class SummaryOutOfRangeError extends DomainError {
	readonly code = "SUMMARY_OUT_OF_RANGE";

	constructor() {
		super("Un total del resumen del mes queda fuera del rango permitido");
	}
}

export const MonthsErrorsFilter = createErrorsFilter([
	[SummaryOutOfRangeError, HttpStatus.UNPROCESSABLE_ENTITY]
]);
