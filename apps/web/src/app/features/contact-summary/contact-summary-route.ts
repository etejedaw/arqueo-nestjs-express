import {
	type ActivatedRouteSnapshot,
	type CanMatchFn,
	type ResolveFn
} from "@angular/router";

import { monthLabel, parseMonth } from "../../shared/utils/month-calendar";

const CONTACT_SEGMENT = 4;
// 7f1c2f0e-3b5a-4c1d-9e2f-0a1b2c3d4e5f
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

function titleWithMonth(heading: string, route: ActivatedRouteSnapshot) {
	const month = parseMonth(
		route.paramMap.get("year"),
		route.paramMap.get("month")
	);
	return month
		? `${heading} de ${monthLabel(month).toLowerCase()} · Arqueo`
		: `${heading} · Arqueo`;
}

export const isContactPath: CanMatchFn = (_route, segments) =>
	UUID.test(segments[CONTACT_SEGMENT]?.path ?? "");

export const monthContactsTitle: ResolveFn<string> = route =>
	titleWithMonth("Contactos", route);

export const contactSummaryTitle: ResolveFn<string> = route =>
	titleWithMonth("Resumen por contacto", route);
