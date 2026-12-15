import type { Transaction } from "../entities/transaction.entity";
import type { TransactionSeries } from "../series/entities/transaction-series.entity";
import type { TransactionPeriod } from "./transaction-period.interface";

export interface DebtorTarget {
	transaction: Transaction;
	series: TransactionSeries;
	debtorSeries: TransactionSeries | null;
	period: TransactionPeriod;
	followingMonths: TransactionPeriod[];
}
