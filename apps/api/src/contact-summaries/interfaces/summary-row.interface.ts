import type { SummaryInstallment } from "./summary-installment.interface";
import type { SummaryRowItem } from "./summary-row-item.interface";

export interface SummaryRow {
	id: string;
	sectionId: string;
	description: string;
	amount: number;
	myShare: number;
	contactId: string | null;
	splitContactId: string | null;
	installment: SummaryInstallment | null;
	items: SummaryRowItem[];
}
