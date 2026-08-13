import {
	ConflictException,
	NotFoundException,
	UnprocessableEntityException
} from "@nestjs/common";

import { createErrorsFilter } from "../common/filters/create-errors-filter";

export class SectionNotFoundError extends Error {
	constructor(readonly sectionId: string) {
		super(`Section ${sectionId} not found`);
		this.name = "SectionNotFoundError";
	}
}

export class SectionCodeAlreadyInUseError extends Error {
	constructor(readonly code: string) {
		super(`Section code ${code} is already in use in this period`);
		this.name = "SectionCodeAlreadyInUseError";
	}
}

export class SectionNotEmptyError extends Error {
	constructor(readonly sectionId: string) {
		super(`Section ${sectionId} still has transactions`);
		this.name = "SectionNotEmptyError";
	}
}

export class InvalidShareError extends Error {
	constructor(
		readonly shareType: string,
		readonly shareValue: number
	) {
		super(`Share value ${shareValue} is not valid for type ${shareType}`);
		this.name = "InvalidShareError";
	}
}

export const SectionsErrorsFilter = createErrorsFilter([
	[SectionNotFoundError, NotFoundException],
	[SectionCodeAlreadyInUseError, ConflictException],
	[SectionNotEmptyError, ConflictException],
	[InvalidShareError, UnprocessableEntityException]
]);
