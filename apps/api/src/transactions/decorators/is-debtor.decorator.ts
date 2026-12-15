import { isUUID, ValidateBy } from "class-validator";

import { MAX_AMOUNT } from "../transactions.constants";

const DEBTOR_KEYS = ["amount", "contactId", "sectionId"];

export function isDebtor(value: unknown): boolean {
	if (typeof value !== "object" || value === null || Array.isArray(value))
		return false;

	const keys = Object.keys(value);
	if (
		keys.length !== DEBTOR_KEYS.length ||
		!DEBTOR_KEYS.every(key => keys.includes(key))
	)
		return false;

	const { amount, contactId, sectionId } = value as Record<string, unknown>;

	return (
		Number.isInteger(amount) &&
		(amount as number) > 0 &&
		(amount as number) <= MAX_AMOUNT &&
		isUUID(contactId) &&
		isUUID(sectionId)
	);
}

export function IsDebtor(): PropertyDecorator {
	return ValidateBy({
		name: "isDebtor",
		validator: { validate: isDebtor }
	});
}
