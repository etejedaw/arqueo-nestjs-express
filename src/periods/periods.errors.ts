import { HttpStatus } from "@nestjs/common";

import { DomainError } from "../common/errors/domain.error";
import { createErrorsFilter } from "../common/filters/create-errors-filter";

export class PeriodNotFoundError extends DomainError {
	readonly code = "PERIOD_NOT_FOUND";

	constructor(
		readonly year: number,
		readonly month: number
	) {
		super("The month does not exist");
	}
}

export class PeriodAlreadyExistsError extends DomainError {
	readonly code = "PERIOD_ALREADY_EXISTS";

	constructor(
		readonly year: number,
		readonly month: number
	) {
		super("That month already exists");
	}
}

export class InvalidPeriodError extends DomainError {
	readonly code = "INVALID_PERIOD";

	constructor(
		readonly year: number,
		readonly month: number
	) {
		super("The month is out of the allowed range");
	}
}

export const PeriodsErrorsFilter = createErrorsFilter([
	[PeriodNotFoundError, HttpStatus.NOT_FOUND],
	[PeriodAlreadyExistsError, HttpStatus.CONFLICT],
	[InvalidPeriodError, HttpStatus.BAD_REQUEST]
]);
