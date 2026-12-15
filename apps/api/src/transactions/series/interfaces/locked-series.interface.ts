import type { TransactionSeries } from "../entities/transaction-series.entity";

export interface LockedSeries {
	series: TransactionSeries;
	debtorSeries: TransactionSeries | null;
}
