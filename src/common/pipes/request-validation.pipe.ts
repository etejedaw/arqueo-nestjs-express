import { ArgumentMetadata, Injectable, ValidationPipe } from "@nestjs/common";

import { validationExceptionFactory } from "../validation/validation-exception.factory";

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

	protected transformPrimitive(
		value: unknown,
		metadata: ArgumentMetadata
	): unknown {
		if (metadata.type === "param") return value;

		return super.transformPrimitive(value, metadata);
	}
}
