import { HttpStatus } from "@nestjs/common";

import { DomainError } from "../common/errors/domain.error";
import { createErrorsFilter } from "../common/filters/create-errors-filter";

export class PeriodNotFoundError extends DomainError {
	readonly code = "PERIOD_NOT_FOUND";

	constructor(
		readonly year: number,
		readonly month: number
	) {
		super("El mes no existe");
	}
}

export class PeriodAlreadyExistsError extends DomainError {
	readonly code = "PERIOD_ALREADY_EXISTS";

	constructor(
		readonly year: number,
		readonly month: number
	) {
		super("Ese mes ya existe");
	}
}

export class InvalidPeriodError extends DomainError {
	readonly code = "INVALID_PERIOD";

	constructor(
		readonly year: number,
		readonly month: number
	) {
		super("El mes está fuera del rango permitido");
	}
}

export const PeriodsErrorsFilter = createErrorsFilter([
	[PeriodNotFoundError, HttpStatus.NOT_FOUND],
	[PeriodAlreadyExistsError, HttpStatus.CONFLICT],
	[InvalidPeriodError, HttpStatus.BAD_REQUEST]
]);
