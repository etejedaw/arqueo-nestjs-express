import {
	ArgumentsHost,
	Catch,
	ExceptionFilter,
	HttpException,
	HttpStatus,
	Logger
} from "@nestjs/common";

import type {
	ErrorBody,
	ErrorResponse
} from "../errors/error-response.interface";
import type { ClientHttpError } from "./client-http-error.interface";
import { sendError } from "./send-error";
import { toLoggableError } from "./to-loggable-error";

const BAD_REQUEST_MESSAGE = "La solicitud no es válida";

const HTTP_ERRORS: Partial<Record<number, ErrorBody>> = {
	[HttpStatus.BAD_REQUEST]: {
		code: "BAD_REQUEST",
		message: BAD_REQUEST_MESSAGE
	},
	[HttpStatus.UNAUTHORIZED]: {
		code: "UNAUTHORIZED",
		message: "Tu sesión expiró o no es válida. Vuelve a ingresar"
	},
	[HttpStatus.FORBIDDEN]: {
		code: "FORBIDDEN",
		message: "No tienes permiso para realizar esta acción"
	},
	[HttpStatus.NOT_FOUND]: {
		code: "NOT_FOUND",
		message: "No se encontró lo que buscas"
	},
	[HttpStatus.PAYLOAD_TOO_LARGE]: {
		code: "PAYLOAD_TOO_LARGE",
		message: "La información enviada es demasiado grande"
	},
	[HttpStatus.UNSUPPORTED_MEDIA_TYPE]: {
		code: "UNSUPPORTED_MEDIA_TYPE",
		message: "La información debe enviarse en formato JSON"
	},
	[HttpStatus.TOO_MANY_REQUESTS]: {
		code: "TOO_MANY_REQUESTS",
		message: "Demasiados intentos. Espera un momento y vuelve a intentar"
	}
};

const INTERNAL_ERROR: ErrorResponse = {
	statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
	code: "INTERNAL_ERROR",
	message: "Ocurrió un error inesperado. Intenta de nuevo más tarde"
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
	private readonly logger = new Logger(AllExceptionsFilter.name);

	catch(exception: unknown, host: ArgumentsHost): void {
		sendError(host, this.toResponse(exception));
	}

	private toResponse(exception: unknown): ErrorResponse {
		if (isClientHttpError(exception))
			return clientErrorResponse(exception.status);

		if (!(exception instanceof HttpException)) {
			this.logUnexpected(exception);
			return INTERNAL_ERROR;
		}

		const statusCode = exception.getStatus();
		const response = exception.getResponse();
		if (isErrorBody(response)) return { statusCode, ...response };

		if (statusCode < 500) return clientErrorResponse(statusCode);

		this.logUnexpected(exception);
		return INTERNAL_ERROR;
	}

	private logUnexpected(exception: unknown): void {
		const { name, message, stack } = toLoggableError(exception);
		this.logger.error(`${name}: ${message}`, stack);
	}
}

function isClientHttpError(exception: unknown): exception is ClientHttpError {
	return (
		typeof exception === "object" &&
		exception !== null &&
		"status" in exception &&
		typeof exception.status === "number" &&
		exception.status >= 400 &&
		exception.status < 500 &&
		"expose" in exception &&
		exception.expose === true
	);
}

function clientErrorResponse(statusCode: number): ErrorResponse {
	const error = HTTP_ERRORS[statusCode];
	if (error) return { statusCode, ...error };

	return {
		statusCode,
		code: HttpStatus[statusCode] ?? "BAD_REQUEST",
		message: BAD_REQUEST_MESSAGE
	};
}

function isErrorBody(response: string | object): response is ErrorBody {
	return (
		typeof response === "object" &&
		"code" in response &&
		typeof response.code === "string"
	);
}
