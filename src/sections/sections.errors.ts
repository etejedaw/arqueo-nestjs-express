import { HttpStatus } from "@nestjs/common";

import { DomainError } from "../common/errors/domain.error";
import { createErrorsFilter } from "../common/filters/create-errors-filter";

export class SectionNotFoundError extends DomainError {
	readonly code = "SECTION_NOT_FOUND";

	constructor(readonly sectionId: string) {
		super("The section does not exist");
	}
}

export class SectionCodeAlreadyInUseError extends DomainError {
	readonly code = "SECTION_CODE_ALREADY_IN_USE";

	constructor(readonly sectionCode: string) {
		super("A section with that code already exists in this month");
	}
}

export class SectionNotEmptyError extends DomainError {
	readonly code = "SECTION_NOT_EMPTY";

	constructor(readonly sectionId: string) {
		super("The section has transactions and cannot be deleted");
	}
}

export class InvalidShareError extends DomainError {
	readonly code = "INVALID_SHARE";

	constructor(
		readonly shareType: string,
		readonly shareValue: number
	) {
		super("The share is not valid for that share type");
	}
}

export const SectionsErrorsFilter = createErrorsFilter([
	[SectionNotFoundError, HttpStatus.NOT_FOUND],
	[SectionCodeAlreadyInUseError, HttpStatus.CONFLICT],
	[SectionNotEmptyError, HttpStatus.CONFLICT],
	[InvalidShareError, HttpStatus.UNPROCESSABLE_ENTITY]
]);
