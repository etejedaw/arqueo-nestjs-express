import { ArgumentMetadata, ValidationPipe } from "@nestjs/common";

export class ExplicitParamsValidationPipe extends ValidationPipe {
	protected transformPrimitive(
		value: unknown,
		metadata: ArgumentMetadata
	): unknown {
		if (metadata.type === "param") return value;

		return super.transformPrimitive(value, metadata);
	}
}
