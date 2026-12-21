import {
	type CanMatchFn,
	type RedirectFunction,
	type ResolveFn
} from "@angular/router";

import {
	currentMonth,
	monthLabel,
	monthPath,
	parseMonth
} from "../../shared/utils/month-calendar";

export const isMonthPath: CanMatchFn = (_route, segments) =>
	parseMonth(segments[1]?.path, segments[2]?.path) !== null;

export const monthTitle: ResolveFn<string> = route => {
	const month = parseMonth(
		route.paramMap.get("year"),
		route.paramMap.get("month")
	);
	return month ? `${monthLabel(month)} · Arqueo` : "Mes · Arqueo";
};

export const redirectToCurrentMonth: RedirectFunction = () =>
	monthPath(currentMonth());
