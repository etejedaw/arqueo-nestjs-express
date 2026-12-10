export const CALENDAR_WEEKDAYS = [
	{ short: "L", full: "lunes" },
	{ short: "M", full: "martes" },
	{ short: "M", full: "miércoles" },
	{ short: "J", full: "jueves" },
	{ short: "V", full: "viernes" },
	{ short: "S", full: "sábado" },
	{ short: "D", full: "domingo" }
] as const;

export const CALENDAR_FIRST_DAY_OF_WEEK = 1;

// 2026-11-03
const DATE_VALUE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const DISPLAY_LOCALE = "es-CL";

const DATE_DISPLAY = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
	day: "numeric",
	month: "short",
	year: "numeric"
});

const DAY_LABEL = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
	weekday: "long",
	day: "numeric",
	month: "long",
	year: "numeric"
});

const MONTH_LABEL = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
	month: "long",
	year: "numeric"
});

function padTwo(value: number) {
	return String(value).padStart(2, "0");
}

function capitalize(text: string) {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

function buildLocalDate(year: number, month: number, day: number) {
	const date = new Date(year, month - 1, day);
	const matches =
		date.getFullYear() === year &&
		date.getMonth() === month - 1 &&
		date.getDate() === day;
	return matches ? date : null;
}

export function parseDateValue(value: string | null | undefined): Date | null {
	if (!value) {
		return null;
	}
	const parts = DATE_VALUE_PATTERN.exec(value);
	if (!parts) {
		return null;
	}
	return buildLocalDate(+parts[1], +parts[2], +parts[3]);
}

export function formatDateValue(date: Date) {
	return `${date.getFullYear()}-${padTwo(date.getMonth() + 1)}-${padTwo(date.getDate())}`;
}

export function formatDateDisplay(date: Date) {
	return DATE_DISPLAY.format(date);
}

export function formatDayLabel(date: Date) {
	return DAY_LABEL.format(date);
}

export function formatCalendarDayLabel(date: Date) {
	const today = isSameDay(date, new Date()) ? ", hoy" : "";
	return formatDayLabel(date) + today;
}

export function formatMonthLabel(date: Date) {
	return capitalize(MONTH_LABEL.format(date));
}

export function startOfDay(date: Date) {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function isSameDay(a: Date, b: Date) {
	return (
		a.getFullYear() === b.getFullYear() &&
		a.getMonth() === b.getMonth() &&
		a.getDate() === b.getDate()
	);
}

export function clampDate(date: Date, min: Date | null, max: Date | null) {
	if (min && date < min) {
		return new Date(min);
	}
	if (max && date > max) {
		return new Date(max);
	}
	return date;
}

export function moveToMonth(date: Date, year: number, monthIndex: number) {
	const lastDay = new Date(year, monthIndex + 1, 0).getDate();
	return new Date(year, monthIndex, Math.min(date.getDate(), lastDay));
}
