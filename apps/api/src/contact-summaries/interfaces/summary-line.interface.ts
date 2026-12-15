import type { SummaryInstallment } from "./summary-installment.interface";
import type { SummaryLineItem } from "./summary-line-item.interface";

export interface SummaryLine {
	transactionId: string;
	sectionId: string;
	sectionName: string;
	description: string;
	amount: number;
	installment: SummaryInstallment | null;
	items: SummaryLineItem[];
}
