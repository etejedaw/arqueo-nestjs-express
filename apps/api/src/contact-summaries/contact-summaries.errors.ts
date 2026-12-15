import { HttpStatus } from "@nestjs/common";

import { DomainError } from "../common/errors/domain.error";
import { createErrorsFilter } from "../common/filters/create-errors-filter";

export class ContactSummaryOutOfRangeError extends DomainError {
	readonly code = "SUMMARY_OUT_OF_RANGE";

	constructor() {
		super("A total in the contact summary is out of the allowed range");
	}
}

export const ContactSummariesErrorsFilter = createErrorsFilter([
	[ContactSummaryOutOfRangeError, HttpStatus.UNPROCESSABLE_ENTITY]
]);
