import { UnprocessableEntityException } from "@nestjs/common";
import type { ValidationError } from "class-validator";

import type { FieldError } from "./field-error.interface";
import {
	DEFAULT_VALIDATION_MESSAGE,
	VALIDATION_MESSAGES
} from "./validation-messages";

export const VALIDATION_FAILED_MESSAGE = "Revisa los datos ingresados";

export function validationExceptionFactory(
	errors: ValidationError[]
): UnprocessableEntityException {
	return new UnprocessableEntityException({
		code: "VALIDATION_FAILED",
		message: VALIDATION_FAILED_MESSAGE,
		details: errors.map(error => toFieldError(error))
	});
}

function toFieldError(error: ValidationError): FieldError {
	const constraints = Object.keys(error.constraints ?? {});

	return {
		field: error.property,
		messages: constraints.map(
			constraint =>
				VALIDATION_MESSAGES[constraint] ?? DEFAULT_VALIDATION_MESSAGE
		)
	};
}
