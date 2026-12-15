import {
	ArgumentsHost,
	Catch,
	ExceptionFilter,
	HttpStatus,
	Type
} from "@nestjs/common";

import { DomainError } from "../errors/domain.error";
import type { ErrorMapping } from "./error-mapping.type";
import { sendError } from "./send-error";

export function createErrorsFilter(
	mappings: readonly ErrorMapping[]
): Type<ExceptionFilter> {
	@Catch(...mappings.map(([ErrorClass]) => ErrorClass))
	class ErrorsFilter implements ExceptionFilter<DomainError> {
		catch(error: DomainError, host: ArgumentsHost): void {
			const mapping = mappings.find(
				([ErrorClass]) => error instanceof ErrorClass
			);

			sendError(host, {
				statusCode: mapping?.[1] ?? HttpStatus.INTERNAL_SERVER_ERROR,
				code: error.code,
				message: error.message,
				...(error.details && { details: error.details })
			});
		}
	}

	return ErrorsFilter;
}
