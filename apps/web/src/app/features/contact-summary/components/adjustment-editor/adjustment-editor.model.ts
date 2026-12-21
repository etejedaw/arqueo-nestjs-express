import {
	type ContactSummaryAdjustment,
	type ContactSummaryContact,
	type MonthRef
} from "../../../../core/models";

export interface AdjustmentEditorData {
	month: MonthRef;
	contact: ContactSummaryContact;
	adjustment: ContactSummaryAdjustment | null;
}

export interface AdjustmentEditorResult {
	changed: boolean;
}

export type AdjustmentDirection = "add" | "subtract";

export interface AdjustmentFormModel {
	amount: string;
	direction: AdjustmentDirection;
	description: string;
}
