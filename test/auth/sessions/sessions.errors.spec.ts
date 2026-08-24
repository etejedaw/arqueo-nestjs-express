import { ArgumentsHost, ExceptionFilter } from "@nestjs/common";
import { FILTER_CATCH_EXCEPTIONS } from "@nestjs/common/constants";

import {
	InvalidRefreshTokenError,
	RefreshTokenAlreadyRotatedError,
	SessionsErrorsFilter
} from "../../../src/auth/sessions/sessions.errors";
import { DomainError } from "../../../src/common/errors/domain.error";

describe("sessions errors", () => {
	it.each([
		{
			error: new InvalidRefreshTokenError(),
			statusCode: 401,
			code: "INVALID_REFRESH_TOKEN",
			message: "Tu sesión expiró o no es válida. Vuelve a ingresar"
		},
		{
			error: new RefreshTokenAlreadyRotatedError(),
			statusCode: 409,
			code: "REFRESH_TOKEN_ALREADY_ROTATED",
			message: "Tu sesión ya se renovó en otra pestaña. Intenta de nuevo"
		}
	])(
		"answers $code with status $statusCode and its Spanish message",
		({ error, statusCode, code, message }) => {
			const { status, json } = catchWith(
				new SessionsErrorsFilter(),
				error
			);

			expect(error.code).toBe(code);
			expect(error.message).toBe(message);
			expect(status).toHaveBeenCalledWith(statusCode);
			expect(json).toHaveBeenCalledWith({ statusCode, code, message });
		}
	);

	it("catches exactly the errors of the sessions module", () => {
		expect(
			Reflect.getMetadata(FILTER_CATCH_EXCEPTIONS, SessionsErrorsFilter)
		).toEqual([InvalidRefreshTokenError, RefreshTokenAlreadyRotatedError]);
	});
});

function catchWith(filter: ExceptionFilter, error: DomainError) {
	const json = jest.fn();
	const status = jest.fn().mockReturnValue({ json });
	const host = {
		switchToHttp: () => ({ getResponse: () => ({ status }) })
	} as unknown as ArgumentsHost;

	filter.catch(error, host);

	return { status, json };
}
