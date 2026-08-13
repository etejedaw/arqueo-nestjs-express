import {
	BadRequestException,
	ConflictException,
	NotFoundException
} from "@nestjs/common";

import { createErrorsFilter } from "../common/filters/create-errors-filter";

export class PeriodNotFoundError extends Error {
	constructor(
		readonly year: number,
		readonly month: number
	) {
		super(`Period ${year}-${month} not found`);
		this.name = "PeriodNotFoundError";
	}
}

export class PeriodAlreadyExistsError extends Error {
	constructor(
		readonly year: number,
		readonly month: number
	) {
		super(`Period ${year}-${month} already exists`);
		this.name = "PeriodAlreadyExistsError";
	}
}

export class InvalidPeriodError extends Error {
	constructor(
		readonly year: number,
		readonly month: number
	) {
		super(`Period ${year}-${month} is out of range`);
		this.name = "InvalidPeriodError";
	}
}

export const PeriodsErrorsFilter = createErrorsFilter([
	[PeriodNotFoundError, NotFoundException],
	[PeriodAlreadyExistsError, ConflictException],
	[InvalidPeriodError, BadRequestException]
]);
