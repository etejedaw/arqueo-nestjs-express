import type { ShareType } from "../types/share-type.type";

export interface TransactionSection {
	id: string;
	periodId: string;
	code: string;
	type: "income" | "expense";
	shareType: ShareType;
	shareValue: number;
	recurringByDefault: boolean;
}
