import { Pipe, type PipeTransform } from "@angular/core";

import { APP_LOCALE } from "../../core/locale/app-locale";

const SHORT_DATE = new Intl.DateTimeFormat(APP_LOCALE, {
	day: "numeric",
	month: "short"
});
// 2026-12-08
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

@Pipe({ name: "itemDate" })
export class ItemDatePipe implements PipeTransform {
	transform(value: string): string {
		const parts = ISO_DAY.exec(value);
		if (!parts) {
			return value;
		}
		return SHORT_DATE.format(new Date(+parts[1], +parts[2] - 1, +parts[3]));
	}
}
