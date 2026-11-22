import type { Transaction } from "../entities/transaction.entity";

export interface LockedSeriesRows {
	current: Transaction;
	following: Transaction[];
}
