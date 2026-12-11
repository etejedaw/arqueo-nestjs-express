import { HttpErrorResponse } from "@angular/common/http";
import { computed, inject, type Signal } from "@angular/core";
import { rxResource } from "@angular/core/rxjs-interop";
import { forkJoin } from "rxjs";

import { type MonthRef } from "../../core/models";
import { apiErrorCode } from "../../core/utils/api-error";
import { MonthSummaryService } from "./month-summary";
import { buildMonthView } from "./month-view";
import { SectionsService } from "./sections";
import { TransactionsService } from "./transactions";

const NOT_FOUND_STATUS = 404;

function isMissingMonth(error: unknown): boolean {
	return (
		error instanceof HttpErrorResponse &&
		error.status === NOT_FOUND_STATUS &&
		apiErrorCode(error) === "PERIOD_NOT_FOUND"
	);
}

export function injectMonthData(month: Signal<MonthRef>) {
	const summaries = inject(MonthSummaryService);
	const sections = inject(SectionsService);
	const transactions = inject(TransactionsService);

	const resource = rxResource({
		params: () => month(),
		stream: ({ params }) =>
			forkJoin({
				summary: summaries.get(params),
				sections: sections.list(params),
				rows: transactions.list(params)
			})
	});

	const view = computed(() =>
		resource.hasValue() ? buildMonthView(resource.value()) : null
	);
	const isMissing = computed(() => isMissingMonth(resource.error()));
	const hasFailed = computed(
		() => resource.status() === "error" && !isMissing()
	);
	const isLoading = computed(() => resource.status() === "loading");

	return {
		view,
		isMissing,
		hasFailed,
		isLoading,
		reload: () => resource.reload()
	};
}
