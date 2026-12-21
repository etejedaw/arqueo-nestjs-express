import {
	type ActivatedRouteSnapshot,
	convertToParamMap,
	type ResolveFn,
	type Route,
	type RouterStateSnapshot,
	UrlSegment
} from "@angular/router";

import {
	contactSummaryTitle,
	isContactPath,
	monthContactsTitle
} from "./contact-summary-route";
import { PRICI_ID } from "./testing/contact-summary-fixtures";

function matches(contactId: string) {
	return isContactPath(
		{} as Route,
		["months", "2026", "12", "contacts", contactId].map(
			path => new UrlSegment(path, {})
		),
		{} as Parameters<typeof isContactPath>[2]
	);
}

function titleOf(resolve: ResolveFn<string>) {
	return resolve(
		{
			paramMap: convertToParamMap({ year: "2026", month: "12" })
		} as unknown as ActivatedRouteSnapshot,
		{} as RouterStateSnapshot
	);
}

describe("contact summary route", () => {
	it("matches only ids the API accepts", () => {
		expect(matches(PRICI_ID)).toBe(true);
		expect(matches("prici")).toBe(false);
		expect(matches(`${PRICI_ID}0`)).toBe(false);
	});

	it("titles each page with its month", () => {
		expect(titleOf(monthContactsTitle)).toBe(
			"Contactos de diciembre 2026 · Arqueo"
		);
		expect(titleOf(contactSummaryTitle)).toBe(
			"Resumen por contacto de diciembre 2026 · Arqueo"
		);
	});
});
