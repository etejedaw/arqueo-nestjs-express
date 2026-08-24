import { ArgumentMetadata, Injectable, ValidationPipe } from "@nestjs/common";
import { ValidationError } from "class-validator";

import { validationExceptionFactory } from "../validation/validation-exception.factory";

const PROTOTYPE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const NULL_CHARACTER = "\u0000";

@Injectable()
export class RequestValidationPipe extends ValidationPipe {
	constructor() {
		super({
			whitelist: true,
			forbidNonWhitelisted: true,
			transform: true,
			stopAtFirstError: true,
			exceptionFactory: validationExceptionFactory
		});
	}

	async transform(
		value: unknown,
		metadata: ArgumentMetadata
	): Promise<unknown> {
		if (metadata.type === "body" && isUnexpectedArray(value, metadata)) {
			await super.transform({}, metadata);
			throw validationExceptionFactory([]);
		}
		if (metadata.type === "body" || metadata.type === "query")
			assertStorableFields(value);

		return await super.transform(value, metadata);
	}

	protected transformPrimitive(
		value: unknown,
		metadata: ArgumentMetadata
	): unknown {
		if (metadata.type === "param") return value;

		return super.transformPrimitive(value, metadata);
	}
}

function isUnexpectedArray(value: unknown, metadata: ArgumentMetadata) {
	return Array.isArray(value) && metadata.metatype !== Array;
}

function assertStorableFields(value: unknown): void {
	if (typeof value !== "object" || value === null || Array.isArray(value))
		return;

	const errors = Object.entries(value).flatMap(([property, fieldValue]) =>
		unstorableFieldErrors(property, fieldValue)
	);
	if (errors.length > 0) throw validationExceptionFactory(errors);
}

function unstorableFieldErrors(
	property: string,
	value: unknown
): ValidationError[] {
	if (PROTOTYPE_KEYS.has(property))
		return [fieldError(property, "whitelistValidation")];
	if (typeof value === "string" && value.includes(NULL_CHARACTER))
		return [fieldError(property, "hasNullCharacter")];

	return [];
}

function fieldError(property: string, constraint: string): ValidationError {
	return Object.assign(new ValidationError(), {
		property,
		constraints: { [constraint]: constraint }
	});
}
