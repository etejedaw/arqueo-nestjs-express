import { ValidateBy } from "class-validator";

const CALENDAR_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MIN_YEAR = 1;

export function isCalendarDate(value: unknown): boolean {
	if (typeof value !== "string") return false;

	const match = CALENDAR_DATE_PATTERN.exec(value);
	if (!match) return false;

	const [year, month, day] = match.slice(1).map(Number);
	const date = new Date(0);
	date.setUTCFullYear(year, month - 1, day);

	return (
		year >= MIN_YEAR &&
		date.getUTCFullYear() === year &&
		date.getUTCMonth() === month - 1 &&
		date.getUTCDate() === day
	);
}

export function IsCalendarDate(): PropertyDecorator {
	return ValidateBy({
		name: "isCalendarDate",
		validator: { validate: isCalendarDate }
	});
}
