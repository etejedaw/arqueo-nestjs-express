import type { Transaction } from "../entities/transaction.entity";
import type { TransactionItemWithShare } from "./transaction-item-with-share.interface";

export interface TransactionWithShare extends Omit<Transaction, "items"> {
	myShare: number;
	items: TransactionItemWithShare[];
}
