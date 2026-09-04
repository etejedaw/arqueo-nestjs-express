import { HttpStatus } from "@nestjs/common";

import { DomainError } from "../common/errors/domain.error";
import { createErrorsFilter } from "../common/filters/create-errors-filter";

export class InvalidCredentialsError extends DomainError {
	readonly code = "INVALID_CREDENTIALS";

	constructor() {
		super("The email or password is incorrect");
	}
}

export const AuthErrorsFilter = createErrorsFilter([
	[InvalidCredentialsError, HttpStatus.UNAUTHORIZED]
]);
