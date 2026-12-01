import { HttpStatus } from "@nestjs/common";

import { DomainError } from "../../common/errors/domain.error";
import { createErrorsFilter } from "../../common/filters/create-errors-filter";

export class InvalidRefreshTokenError extends DomainError {
	readonly code = "INVALID_REFRESH_TOKEN";

	constructor() {
		super("Your session has expired or is invalid. Please log in again");
	}
}

export class RefreshTokenAlreadyRotatedError extends DomainError {
	readonly code = "REFRESH_TOKEN_ALREADY_ROTATED";

	constructor() {
		super(
			"Your session was already renewed in another tab. Please try again"
		);
	}
}

export const SessionsErrorsFilter = createErrorsFilter([
	[InvalidRefreshTokenError, HttpStatus.UNAUTHORIZED],
	[RefreshTokenAlreadyRotatedError, HttpStatus.CONFLICT]
]);
