import { ValidateBy } from "class-validator";

import { MAX_INSTALLMENT_TOTAL } from "../transactions.constants";

const INSTALLMENT_KEYS = ["number", "total"];

export function isInstallment(value: unknown): boolean {
	if (typeof value !== "object" || value === null || Array.isArray(value))
		return false;

	const keys = Object.keys(value);
	if (
		keys.length !== INSTALLMENT_KEYS.length ||
		!INSTALLMENT_KEYS.every(key => keys.includes(key))
	)
		return false;

	const { number, total } = value as Record<string, unknown>;

	return (
		Number.isInteger(number) &&
		Number.isInteger(total) &&
		(number as number) >= 1 &&
		(number as number) <= (total as number) &&
		(total as number) <= MAX_INSTALLMENT_TOTAL
	);
}

export function IsInstallment(): PropertyDecorator {
	return ValidateBy({
		name: "isInstallment",
		validator: { validate: isInstallment }
	});
}
