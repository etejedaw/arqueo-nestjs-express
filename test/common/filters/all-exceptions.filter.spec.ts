import {
	ArgumentsHost,
	BadRequestException,
	ForbiddenException,
	InternalServerErrorException,
	Logger,
	NotFoundException,
	PayloadTooLargeException,
	UnauthorizedException,
	UnprocessableEntityException,
	UnsupportedMediaTypeException
} from "@nestjs/common";
import { ThrottlerException } from "@nestjs/throttler";
import { QueryFailedError } from "typeorm";

import { AllExceptionsFilter } from "../../../src/common/filters/all-exceptions.filter";

const EMAIL = "ana.perez@arqueo.test";
const PASSWORD_HASH = "$2b$04$hash-que-no-debe-salir";

const INTERNAL_ERROR = {
	statusCode: 500,
	code: "INTERNAL_ERROR",
	message: "Ocurrió un error inesperado. Intenta de nuevo más tarde"
};

function hostCapturing() {
	const json = jest.fn();
	const status = jest.fn().mockReturnValue({ json });
	const host = {
		switchToHttp: () => ({ getResponse: () => ({ status }) })
	} as unknown as ArgumentsHost;

	return { host, status, json };
}

function catchWithFilter(exception: unknown) {
	const { host, status, json } = hostCapturing();
	new AllExceptionsFilter().catch(exception, host);

	return { status, json };
}

function bodyParserError(status: number, type: string): Error {
	return Object.assign(new Error(type), {
		status,
		statusCode: status,
		expose: true,
		type
	});
}

function uniqueViolationOnEmail(): QueryFailedError {
	const driverError = Object.assign(
		new Error(
			'duplicate key value violates unique constraint "uq_users_email"'
		),
		{
			code: "23505",
			detail: `Key (email)=(${EMAIL}) already exists.`,
			constraint: "uq_users_email",
			table: "users"
		}
	);

	return new QueryFailedError(
		`INSERT INTO "users"("email", "password") VALUES ($1, $2) -- ${EMAIL}`,
		[EMAIL, PASSWORD_HASH],
		driverError
	);
}

describe("AllExceptionsFilter", () => {
	let loggerError: jest.SpyInstance;

	beforeEach(() => {
		loggerError = jest
			.spyOn(Logger.prototype, "error")
			.mockImplementation(() => undefined);
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it.each([
		[
			new BadRequestException(),
			400,
			"BAD_REQUEST",
			"La solicitud no es válida"
		],
		[
			new UnauthorizedException(),
			401,
			"UNAUTHORIZED",
			"Tu sesión expiró o no es válida. Vuelve a ingresar"
		],
		[
			new ForbiddenException(),
			403,
			"FORBIDDEN",
			"No tienes permiso para realizar esta acción"
		],
		[
			new NotFoundException(),
			404,
			"NOT_FOUND",
			"No se encontró lo que buscas"
		],
		[
			new PayloadTooLargeException(),
			413,
			"PAYLOAD_TOO_LARGE",
			"La información enviada es demasiado grande"
		],
		[
			new UnsupportedMediaTypeException(),
			415,
			"UNSUPPORTED_MEDIA_TYPE",
			"La información debe enviarse en formato JSON"
		],
		[
			new ThrottlerException(),
			429,
			"TOO_MANY_REQUESTS",
			"Demasiados intentos. Espera un momento y vuelve a intentar"
		]
	])(
		"answers %p with status %i and code %s",
		(exception, statusCode, code, message) => {
			const { status, json } = catchWithFilter(exception);

			expect(status).toHaveBeenCalledWith(statusCode);
			expect(json).toHaveBeenCalledWith({ statusCode, code, message });
		}
	);

	it("does not expose the English message of a Nest exception", () => {
		const { json } = catchWithFilter(
			new BadRequestException("Validation failed (uuid is expected)")
		);

		expect(JSON.stringify(json.mock.calls)).not.toContain("uuid");
	});

	it("keeps the code, message and details of an exception that already brings them", () => {
		const { status, json } = catchWithFilter(
			new UnprocessableEntityException({
				code: "VALIDATION_FAILED",
				message: "Revisa los datos ingresados",
				details: [{ field: "name", messages: ["Es obligatorio"] }]
			})
		);

		expect(status).toHaveBeenCalledWith(422);
		expect(json).toHaveBeenCalledWith({
			statusCode: 422,
			code: "VALIDATION_FAILED",
			message: "Revisa los datos ingresados",
			details: [{ field: "name", messages: ["Es obligatorio"] }]
		});
	});

	it("answers 400 BAD_REQUEST for malformed JSON from the body parser", () => {
		const { status, json } = catchWithFilter(
			bodyParserError(400, "entity.parse.failed")
		);

		expect(status).toHaveBeenCalledWith(400);
		expect(json).toHaveBeenCalledWith({
			statusCode: 400,
			code: "BAD_REQUEST",
			message: "La solicitud no es válida"
		});
	});

	it("answers 413 PAYLOAD_TOO_LARGE for a body that is too large", () => {
		const { status, json } = catchWithFilter(
			bodyParserError(413, "entity.too.large")
		);

		expect(status).toHaveBeenCalledWith(413);
		expect(json).toHaveBeenCalledWith({
			statusCode: 413,
			code: "PAYLOAD_TOO_LARGE",
			message: "La información enviada es demasiado grande"
		});
	});

	it("answers an unmapped client status with its name and the generic message", () => {
		const { status, json } = catchWithFilter(
			bodyParserError(406, "not.acceptable")
		);

		expect(status).toHaveBeenCalledWith(406);
		expect(json).toHaveBeenCalledWith({
			statusCode: 406,
			code: "NOT_ACCEPTABLE",
			message: "La solicitud no es válida"
		});
	});

	it("answers 500 for an error that carries a 5xx status", () => {
		const { status, json } = catchWithFilter(
			bodyParserError(502, "upstream")
		);

		expect(status).toHaveBeenCalledWith(500);
		expect(json).toHaveBeenCalledWith(INTERNAL_ERROR);
	});

	it("answers 500 without the message of a plain error", () => {
		const { status, json } = catchWithFilter(new Error("secreto"));

		expect(status).toHaveBeenCalledWith(500);
		expect(json).toHaveBeenCalledWith(INTERNAL_ERROR);
	});

	it("answers 500 for an HttpException with a 5xx status", () => {
		const { status, json } = catchWithFilter(
			new InternalServerErrorException("secreto")
		);

		expect(status).toHaveBeenCalledWith(500);
		expect(json).toHaveBeenCalledWith(INTERNAL_ERROR);
	});

	describe("logging of unexpected errors", () => {
		function loggedText(): string {
			return JSON.stringify(loggerError.mock.calls);
		}

		it("logs the type, message and stack of a database error, without its parameters or detail", () => {
			const error = uniqueViolationOnEmail();

			const { json } = catchWithFilter(error);

			expect(loggerError).toHaveBeenCalledTimes(1);
			expect(loggerError).toHaveBeenCalledWith(
				'QueryFailedError: duplicate key value violates unique constraint "uq_users_email"',
				error.stack
			);
			expect(loggedText()).not.toContain(EMAIL);
			expect(loggedText()).not.toContain(PASSWORD_HASH);
			expect(loggedText()).not.toContain("INSERT INTO");
			expect(json).toHaveBeenCalledWith(INTERNAL_ERROR);
		});

		it("logs the type, message and stack of a plain error", () => {
			const error = new TypeError("Cannot read properties of undefined");

			catchWithFilter(error);

			expect(loggerError).toHaveBeenCalledWith(
				"TypeError: Cannot read properties of undefined",
				error.stack
			);
		});

		it("does not log the content of what is not an Error", () => {
			catchWithFilter({ email: EMAIL });

			expect(loggerError).toHaveBeenCalledTimes(1);
			expect(loggedText()).not.toContain(EMAIL);
		});

		it("does not log expected client errors", () => {
			catchWithFilter(new BadRequestException());
			catchWithFilter(new UnauthorizedException());
			catchWithFilter(bodyParserError(400, "entity.parse.failed"));

			expect(loggerError).not.toHaveBeenCalled();
		});
	});
});
