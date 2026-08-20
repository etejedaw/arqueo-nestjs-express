import { HttpStatus } from "@nestjs/common";

import { DomainError } from "../common/errors/domain.error";
import { createErrorsFilter } from "../common/filters/create-errors-filter";

export class UserNotFoundError extends DomainError {
	readonly code = "USER_NOT_FOUND";

	constructor(readonly userId: string) {
		super("El usuario no existe");
	}
}

export class EmailAlreadyInUseError extends DomainError {
	readonly code = "EMAIL_ALREADY_IN_USE";

	constructor(readonly email: string) {
		super("Ya existe un usuario con ese email");
	}
}

export class LastAdminError extends DomainError {
	readonly code = "LAST_ADMIN";

	constructor(readonly userId: string) {
		super("No se puede dejar la instancia sin un administrador activo");
	}
}

export const UsersErrorsFilter = createErrorsFilter([
	[UserNotFoundError, HttpStatus.NOT_FOUND],
	[EmailAlreadyInUseError, HttpStatus.CONFLICT],
	[LastAdminError, HttpStatus.CONFLICT]
]);
