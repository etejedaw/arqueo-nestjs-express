import { type MonthRef } from "./period.model";
import { type ShareType } from "./section.model";

export type SeriesKind = "recurring" | "installment";

export type TransactionScope = "this" | "following";

export interface TransactionSeries {
	id: string;
	kind: SeriesKind;
	endedAt: string | null;
}

export interface Installment {
	number: number;
	total: number;
}

export interface TransactionItem {
	id: string;
	description: string;
	amount: number;
	shareType: ShareType | null;
	shareValue: number | null;
	myShare: number;
	date: string;
}

export interface TransactionDebtorBody {
	contactId: string;
	amount: number;
	sectionId: string;
}

export interface TransactionDebtor extends Omit<
	TransactionDebtorBody,
	"sectionId"
> {
	sectionId: string | null;
}

export interface Transaction {
	id: string;
	sectionId: string;
	description: string;
	amount: number;
	shareType: ShareType | null;
	shareValue: number | null;
	myShare: number;
	paid: boolean;
	paidAt: string | null;
	sortOrder: number;
	notes: string | null;
	series: TransactionSeries | null;
	installment: Installment | null;
	contactId: string | null;
	splitContactId: string | null;
	debtor: TransactionDebtor | null;
	items: TransactionItem[];
}

export interface Propagation {
	applied: MonthRef[];
	skipped: MonthRef[];
}

export interface PropagatedTransaction extends Transaction {
	propagation: Propagation | null;
}

export interface CreateTransactionBody {
	sectionId: string;
	description: string;
	amount: number;
	shareType?: ShareType | null;
	shareValue?: number | null;
	paid?: boolean;
	notes?: string | null;
	sortOrder?: number;
	recurring?: boolean;
	installment?: Installment;
	contactId?: string | null;
	splitContactId?: string | null;
	debtor?: TransactionDebtorBody | null;
}

export type UpdateTransactionBody = Partial<
	Pick<
		CreateTransactionBody,
		| "sectionId"
		| "description"
		| "amount"
		| "shareType"
		| "shareValue"
		| "paid"
		| "notes"
		| "sortOrder"
		| "recurring"
		| "installment"
		| "contactId"
		| "splitContactId"
		| "debtor"
	>
>;

export interface CreateTransactionItemBody {
	description: string;
	amount: number;
	date: string;
	shareType?: ShareType | null;
	shareValue?: number | null;
}

export type UpdateTransactionItemBody = Partial<CreateTransactionItemBody>;
