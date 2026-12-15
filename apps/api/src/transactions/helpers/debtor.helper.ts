import type { MonthDebtor } from "../interfaces/month-debtor.interface";
import { MAX_DESCRIPTION_LENGTH } from "../transactions.constants";
import type { DebtorRow } from "../types/debtor-row.type";
import type { DebtorSeries } from "../types/debtor-series.type";

export function debtorOf(
	series: DebtorSeries,
	debtorRow: DebtorRow | undefined
): MonthDebtor | null {
	const contactId = debtorRow?.contactId ?? series.debtorContactId;
	const amount = debtorRow?.amount ?? series.debtorAmount;
	if (contactId === null || amount === null) return null;

	return { contactId, amount, sectionId: debtorRow?.sectionId ?? null };
}

export function debtorDescription(
	description: string,
	contactName: string
): string {
	const suffix = ` ${contactName}`;
	const available = MAX_DESCRIPTION_LENGTH - Array.from(suffix).length;
	const base = Array.from(description).slice(0, available).join("");

	return `${base.trimEnd()}${suffix}`;
}
