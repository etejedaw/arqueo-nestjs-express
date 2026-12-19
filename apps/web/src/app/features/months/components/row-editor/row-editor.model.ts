import {
	type MonthRef,
	type Section,
	type Transaction,
	type TransactionItem
} from "../../../../core/models";

export interface RowEditorData {
	month: MonthRef;
	sections: Section[];
	row: Transaction | null;
	sectionId: string | null;
}

export interface RowEditorResult {
	changed: boolean;
}

export type RowShareMode = "section" | "percent" | "fixed";

export type RowRepeat = "once" | "monthly" | "installments";

export type EditedItem = TransactionItem | "new" | null;

export interface RowFormModel {
	amount: string;
	description: string;
	sectionId: string;
	shareMode: RowShareMode;
	shareValue: string;
	repeat: RowRepeat;
	installmentNumber: string;
	installmentTotal: string;
	stopRepeating: boolean;
	notes: string;
	contactId: string;
	splitContactId: string;
	hasDebtor: boolean;
	debtorContactId: string;
	debtorAmount: string;
	debtorSectionId: string;
}
