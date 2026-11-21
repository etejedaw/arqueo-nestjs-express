import { ValidateBy, ValidationArguments } from "class-validator";

export function excludesInstallment(
	recurring: unknown,
	{ object }: ValidationArguments
): boolean {
	const { installment } = object as { installment?: unknown };

	return !(recurring === true && installment !== undefined);
}

export function ExcludesInstallment(): PropertyDecorator {
	return ValidateBy({
		name: "excludesInstallment",
		validator: { validate: excludesInstallment }
	});
}
