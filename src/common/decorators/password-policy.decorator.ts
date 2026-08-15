import { applyDecorators } from "@nestjs/common";
import { IsAlphanumeric, MinLength } from "class-validator";

export const PASSWORD_POLICY = {
	minLength: 8
} as const;

export function PasswordPolicy(): PropertyDecorator {
	return applyDecorators(
		MinLength(PASSWORD_POLICY.minLength),
		IsAlphanumeric()
	);
}
