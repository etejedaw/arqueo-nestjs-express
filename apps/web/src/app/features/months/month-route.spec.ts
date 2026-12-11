import {
	type ActivatedRouteSnapshot,
	convertToParamMap,
	type Route,
	type RouterStateSnapshot,
	UrlSegment
} from "@angular/router";

import { isMonthPath, monthTitle, redirectToCurrentMonth } from "./month-route";

function matches(...paths: string[]) {
	return isMonthPath(
		{} as Route,
		paths.map(path => new UrlSegment(path, {})),
		{} as Parameters<typeof isMonthPath>[2]
	);
}

function snapshotWith(params: Record<string, string>) {
	return {
		paramMap: convertToParamMap(params)
	} as unknown as ActivatedRouteSnapshot;
}

describe("month route", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("matches only months the API accepts", () => {
		expect(matches("months", "2026", "12")).toBe(true);
		expect(matches("months", "2026", "13")).toBe(false);
		expect(matches("months", "1999", "1")).toBe(false);
	});

	it("titles the page with the month in Spanish", () => {
		const title = monthTitle(
			snapshotWith({ year: "2026", month: "12" }),
			{} as RouterStateSnapshot
		);

		expect(title).toBe("Diciembre 2026 · Arqueo");
	});

	it("redirects the start page to the current month in Santiago", () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2027-01-01T02:30:00Z"));

		expect(
			redirectToCurrentMonth(
				{} as Parameters<typeof redirectToCurrentMonth>[0]
			)
		).toBe("/months/2026/12");
	});
});
