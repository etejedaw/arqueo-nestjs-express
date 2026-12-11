import { formatCurrency } from "@angular/common";

import { APP_CURRENCY, APP_LOCALE } from "../../core/locale/app-locale";
import { type SectionType } from "../../core/models";

const MINUS_SIGN = "−";
const PLUS_SIGN = "+";
const PERCENT_FORMAT = new Intl.NumberFormat(APP_LOCALE, {
	maximumFractionDigits: 1
});

export function formatMoney(value: number): string {
	return formatCurrency(value, APP_LOCALE, "$", APP_CURRENCY, "1.0-0");
}

export function formatSignedMoney(value: number, type: SectionType): string {
	if (value === 0) {
		return formatMoney(0);
	}
	const entersMoney = (type === "income") === value > 0;
	return `${entersMoney ? PLUS_SIGN : MINUS_SIGN}${formatMoney(Math.abs(value))}`;
}

export function formatPercentOfIncome(value: number): string {
	if (value > 0 && value < 1) {
		return "<1%";
	}
	return `${PERCENT_FORMAT.format(value)}%`;
}
