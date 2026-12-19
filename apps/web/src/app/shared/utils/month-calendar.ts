import { type MonthRef } from "../../core/models";
import { type CalendarDay } from "./month-calendar.model";

const MONTH_NAMES = [
	"enero",
	"febrero",
	"marzo",
	"abril",
	"mayo",
	"junio",
	"julio",
	"agosto",
	"septiembre",
	"octubre",
	"noviembre",
	"diciembre"
] as const;

const MONTHS_PER_YEAR = 12;
export const FIRST_YEAR = 2000;
export const LAST_YEAR = 2100;
const SANTIAGO_DATE = new Intl.DateTimeFormat("en-US", {
	timeZone: "America/Santiago",
	year: "numeric",
	month: "numeric",
	day: "numeric"
});
const DECIMAL_INTEGER = /^\d+$/;

function padTwo(value: number): string {
	return String(value).padStart(2, "0");
}

function capitalize(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

export function monthName({ month }: MonthRef): string {
	return MONTH_NAMES[month - 1];
}

export function monthLabel(ref: MonthRef): string {
	return `${capitalize(monthName(ref))} ${ref.year}`;
}

export function shortMonthLabel(ref: MonthRef): string {
	return capitalize(monthName(ref).slice(0, 3));
}

export function todayInSantiago(now: Date = new Date()): CalendarDay {
	const parts = SANTIAGO_DATE.formatToParts(now);
	const part = (type: Intl.DateTimeFormatPartTypes) =>
		Number(parts.find(candidate => candidate.type === type)?.value);
	return { year: part("year"), month: part("month"), day: part("day") };
}

export function currentMonth(now: Date = new Date()): MonthRef {
	const { year, month } = todayInSantiago(now);
	return { year, month };
}

export function defaultDayIn(target: MonthRef, now: Date = new Date()): string {
	const today = todayInSantiago(now);
	const day = isSameMonth(today, target) ? today.day : 1;
	return `${target.year}-${padTwo(target.month)}-${padTwo(day)}`;
}

export function nextMonth({ year, month }: MonthRef): MonthRef {
	return month === MONTHS_PER_YEAR
		? { year: year + 1, month: 1 }
		: { year, month: month + 1 };
}

export function compareMonths(a: MonthRef, b: MonthRef): number {
	return a.year - b.year || a.month - b.month;
}

export function isSameMonth(a: MonthRef, b: MonthRef): boolean {
	return compareMonths(a, b) === 0;
}

export function monthPath({ year, month }: MonthRef): string {
	return `/months/${year}/${month}`;
}

export function monthContactsPath(month: MonthRef): string {
	return `${monthPath(month)}/contacts`;
}

export function parseMonth(
	year: string | null | undefined,
	month: string | null | undefined
): MonthRef | null {
	if (!year || !month) {
		return null;
	}
	if (!DECIMAL_INTEGER.test(year) || !DECIMAL_INTEGER.test(month)) {
		return null;
	}
	const ref = { year: Number(year), month: Number(month) };
	const validYear = ref.year >= FIRST_YEAR && ref.year <= LAST_YEAR;
	const validMonth = ref.month >= 1 && ref.month <= MONTHS_PER_YEAR;
	return validYear && validMonth ? ref : null;
}
