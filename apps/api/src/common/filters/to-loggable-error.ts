import type { LoggableError } from "./loggable-error.interface";

const NON_ERROR_MESSAGE = "A value that is not an Error was thrown";

export function toLoggableError(exception: unknown): LoggableError {
	if (!(exception instanceof Error))
		return { name: typeof exception, message: NON_ERROR_MESSAGE };

	const { name, message, stack } = exception;
	return { name, message, stack };
}
