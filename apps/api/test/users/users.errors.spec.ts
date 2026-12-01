import { ArgumentsHost, ExceptionFilter } from "@nestjs/common";
import { FILTER_CATCH_EXCEPTIONS } from "@nestjs/common/constants";

import { DomainError } from "../../src/common/errors/domain.error";
import {
	EmailAlreadyInUseError,
	LastAdminError,
	UserNotFoundError,
	UsersErrorsFilter
} from "../../src/users/users.errors";

const USER_ID = "5b6f3c1e-8a2d-4f7b-9c0e-1d2a3b4c5d6e";
const EMAIL = "ada@arqueo.test";

describe("users errors", () => {
	it.each([
		{
			error: new UserNotFoundError(USER_ID),
			statusCode: 404,
			code: "USER_NOT_FOUND",
			message: "The user does not exist"
		},
		{
			error: new EmailAlreadyInUseError(EMAIL),
			statusCode: 409,
			code: "EMAIL_ALREADY_IN_USE",
			message: "A user with that email already exists"
		},
		{
			error: new LastAdminError(USER_ID),
			statusCode: 409,
			code: "LAST_ADMIN",
			message:
				"The instance cannot be left without an active administrator"
		}
	])(
		"answers $code with status $statusCode and its Spanish message",
		({ error, statusCode, code, message }) => {
			const { status, json } = catchWith(new UsersErrorsFilter(), error);

			expect(error.code).toBe(code);
			expect(error.message).toBe(message);
			expect(status).toHaveBeenCalledWith(statusCode);
			expect(json).toHaveBeenCalledWith({ statusCode, code, message });
		}
	);

	it("catches exactly the errors of the users module", () => {
		expect(
			Reflect.getMetadata(FILTER_CATCH_EXCEPTIONS, UsersErrorsFilter)
		).toEqual([UserNotFoundError, EmailAlreadyInUseError, LastAdminError]);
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
