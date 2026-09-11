import { applyDecorators } from "@nestjs/common";
import { IsAlphanumeric, MaxLength, MinLength } from "class-validator";

export const PASSWORD_POLICY = {
	minLength: 8,
	maxLength: 15
} as const;

export function PasswordPolicy(): PropertyDecorator {
	return applyDecorators(
		MinLength(PASSWORD_POLICY.minLength),
		MaxLength(PASSWORD_POLICY.maxLength),
		IsAlphanumeric()
	);
}
