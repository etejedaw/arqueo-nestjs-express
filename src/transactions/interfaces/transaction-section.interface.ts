import type { ShareType } from "../types/share-type.type";

export interface TransactionSection {
	id: string;
	periodId: string;
	shareType: ShareType;
	shareValue: number;
}
