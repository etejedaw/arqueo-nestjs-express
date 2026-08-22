import { HttpStatus } from "@nestjs/common";

import { DomainError } from "../../common/errors/domain.error";
import { createErrorsFilter } from "../../common/filters/create-errors-filter";

export class InvalidRefreshTokenError extends DomainError {
	readonly code = "INVALID_REFRESH_TOKEN";

	constructor() {
		super("Tu sesión expiró o no es válida. Vuelve a ingresar");
	}
}

export class RefreshTokenAlreadyRotatedError extends DomainError {
	readonly code = "REFRESH_TOKEN_ALREADY_ROTATED";

	constructor() {
		super("Tu sesión ya se renovó en otra pestaña. Intenta de nuevo");
	}
}

export const SessionsErrorsFilter = createErrorsFilter([
	[InvalidRefreshTokenError, HttpStatus.UNAUTHORIZED],
	[RefreshTokenAlreadyRotatedError, HttpStatus.CONFLICT]
]);
