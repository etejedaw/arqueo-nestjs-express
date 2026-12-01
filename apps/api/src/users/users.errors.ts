import { HttpStatus } from "@nestjs/common";

import { DomainError } from "../common/errors/domain.error";
import { createErrorsFilter } from "../common/filters/create-errors-filter";

export class UserNotFoundError extends DomainError {
	readonly code = "USER_NOT_FOUND";

	constructor(readonly userId: string) {
		super("The user does not exist");
	}
}

export class EmailAlreadyInUseError extends DomainError {
	readonly code = "EMAIL_ALREADY_IN_USE";

	constructor(readonly email: string) {
		super("A user with that email already exists");
	}
}

export class LastAdminError extends DomainError {
	readonly code = "LAST_ADMIN";

	constructor(readonly userId: string) {
		super("The instance cannot be left without an active administrator");
	}
}

export const UsersErrorsFilter = createErrorsFilter([
	[UserNotFoundError, HttpStatus.NOT_FOUND],
	[EmailAlreadyInUseError, HttpStatus.CONFLICT],
	[LastAdminError, HttpStatus.CONFLICT]
]);
