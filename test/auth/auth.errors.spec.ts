import { ArgumentsHost, ExceptionFilter } from "@nestjs/common";
import { FILTER_CATCH_EXCEPTIONS } from "@nestjs/common/constants";

import {
	AuthErrorsFilter,
	InvalidCredentialsError
} from "../../src/auth/auth.errors";
import { DomainError } from "../../src/common/errors/domain.error";

describe("auth errors", () => {
	it.each([
		{
			error: new InvalidCredentialsError(),
			statusCode: 401,
			code: "INVALID_CREDENTIALS",
			message: "El email o la contraseña no son correctos"
		}
	])(
		"answers $code with status $statusCode and its Spanish message",
		({ error, statusCode, code, message }) => {
			const { status, json } = catchWith(new AuthErrorsFilter(), error);

			expect(error.code).toBe(code);
			expect(error.message).toBe(message);
			expect(status).toHaveBeenCalledWith(statusCode);
			expect(json).toHaveBeenCalledWith({ statusCode, code, message });
		}
	);

	it("catches exactly the errors of the auth module", () => {
		expect(
			Reflect.getMetadata(FILTER_CATCH_EXCEPTIONS, AuthErrorsFilter)
		).toEqual([InvalidCredentialsError]);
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
