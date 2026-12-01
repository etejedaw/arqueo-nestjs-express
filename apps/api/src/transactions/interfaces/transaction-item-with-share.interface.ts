import type { TransactionItem } from "../entities/transaction-item.entity";

export interface TransactionItemWithShare extends TransactionItem {
	myShare: number;
}
