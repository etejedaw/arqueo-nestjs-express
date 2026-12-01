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

const BAD_REQUEST_MESSAGE = "The request is not valid";

const HTTP_ERRORS: Partial<Record<number, ErrorBody>> = {
	[HttpStatus.BAD_REQUEST]: {
		code: "BAD_REQUEST",
		message: BAD_REQUEST_MESSAGE
	},
	[HttpStatus.UNAUTHORIZED]: {
		code: "UNAUTHORIZED",
		message: "Your session has expired or is invalid. Please log in again"
	},
	[HttpStatus.FORBIDDEN]: {
		code: "FORBIDDEN",
		message: "You do not have permission to perform this action"
	},
	[HttpStatus.NOT_FOUND]: {
		code: "NOT_FOUND",
		message: "The requested resource was not found"
	},
	[HttpStatus.PAYLOAD_TOO_LARGE]: {
		code: "PAYLOAD_TOO_LARGE",
		message: "The request body is too large"
	},
	[HttpStatus.UNSUPPORTED_MEDIA_TYPE]: {
		code: "UNSUPPORTED_MEDIA_TYPE",
		message: "The request body must be sent as JSON"
	},
	[HttpStatus.TOO_MANY_REQUESTS]: {
		code: "TOO_MANY_REQUESTS",
		message: "Too many attempts. Wait a moment and try again"
	}
};

const INTERNAL_ERROR: ErrorResponse = {
	statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
	code: "INTERNAL_ERROR",
	message: "An unexpected error occurred. Please try again later"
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
