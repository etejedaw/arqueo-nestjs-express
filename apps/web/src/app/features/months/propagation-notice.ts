import { type Propagation } from "../../core/models";
import { monthName } from "../../shared/utils/month-calendar";

const MONTH_LIST = new Intl.ListFormat("es", {
	style: "long",
	type: "conjunction"
});

export function propagationNotice(
	propagation: Propagation | null
): string | null {
	const skipped = propagation?.skipped ?? [];
	if (skipped.length === 0) {
		return null;
	}
	const months = MONTH_LIST.format(
		skipped.map(month => `${monthName(month)} ${month.year}`)
	);
	return skipped.length === 1
		? `No se aplicó en ${months}: ese mes no tiene la sección.`
		: `No se aplicó en ${months}: esos meses no tienen la sección.`;
}
