import { ConflictException, UnauthorizedException } from "@nestjs/common";

import { createErrorsFilter } from "../../common/filters/create-errors-filter";

export class InvalidRefreshTokenError extends Error {
	constructor() {
		super("Invalid or expired refresh token");
		this.name = "InvalidRefreshTokenError";
	}
}

export class RefreshTokenAlreadyRotatedError extends Error {
	constructor() {
		super("Refresh token was already rotated, retry with the new one");
		this.name = "RefreshTokenAlreadyRotatedError";
	}
}

export const SessionsErrorsFilter = createErrorsFilter([
	[InvalidRefreshTokenError, UnauthorizedException],
	[RefreshTokenAlreadyRotatedError, ConflictException]
]);
