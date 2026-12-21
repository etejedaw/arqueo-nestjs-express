import { computed, inject, type Signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute } from "@angular/router";

import { type MonthRef } from "../../core/models";
import { currentMonth, parseMonth } from "../../shared/utils/month-calendar";

export function injectRouteMonth(): Signal<MonthRef> {
	const params = toSignal(inject(ActivatedRoute).paramMap, {
		requireSync: true
	});
	return computed(
		() =>
			parseMonth(params().get("year"), params().get("month")) ??
			currentMonth()
	);
}
