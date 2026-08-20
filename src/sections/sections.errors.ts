import { HttpStatus } from "@nestjs/common";

import { DomainError } from "../common/errors/domain.error";
import { createErrorsFilter } from "../common/filters/create-errors-filter";

export class SectionNotFoundError extends DomainError {
	readonly code = "SECTION_NOT_FOUND";

	constructor(readonly sectionId: string) {
		super("La sección no existe");
	}
}

export class SectionCodeAlreadyInUseError extends DomainError {
	readonly code = "SECTION_CODE_ALREADY_IN_USE";

	constructor(readonly sectionCode: string) {
		super("Ya hay una sección con ese código en este mes");
	}
}

export class SectionNotEmptyError extends DomainError {
	readonly code = "SECTION_NOT_EMPTY";

	constructor(readonly sectionId: string) {
		super("La sección tiene movimientos y no se puede borrar");
	}
}

export class InvalidShareError extends DomainError {
	readonly code = "INVALID_SHARE";

	constructor(
		readonly shareType: string,
		readonly shareValue: number
	) {
		super("La parte no es válida para ese tipo de reparto");
	}
}

export const SectionsErrorsFilter = createErrorsFilter([
	[SectionNotFoundError, HttpStatus.NOT_FOUND],
	[SectionCodeAlreadyInUseError, HttpStatus.CONFLICT],
	[SectionNotEmptyError, HttpStatus.CONFLICT],
	[InvalidShareError, HttpStatus.UNPROCESSABLE_ENTITY]
]);
