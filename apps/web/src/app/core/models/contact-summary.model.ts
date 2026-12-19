import { type Adjustment } from "./adjustment.model";
import { type Installment } from "./transaction.model";

export interface ContactSummaryContact {
	id: string;
	name: string;
	deletedAt: string | null;
}

export interface ContactSummaryItem {
	id: string;
	description: string;
	date: string;
	amount: number;
}

export interface ContactSummaryLine {
	transactionId: string;
	sectionId: string;
	sectionName: string;
	description: string;
	amount: number;
	installment: Installment | null;
	items: ContactSummaryItem[];
}

export type ContactSummaryAdjustment = Pick<
	Adjustment,
	"id" | "description" | "amount" | "sortOrder"
>;

export interface ContactSummaryGroup<Line> {
	lines: Line[];
	subtotal: number;
}

export interface ContactSummary {
	contact: ContactSummaryContact;
	shared: ContactSummaryGroup<ContactSummaryLine>;
	owed: ContactSummaryGroup<ContactSummaryLine>;
	adjustments: ContactSummaryGroup<ContactSummaryAdjustment>;
	total: number;
}

export interface ContactSummaryTotal {
	contact: ContactSummaryContact;
	total: number;
}
