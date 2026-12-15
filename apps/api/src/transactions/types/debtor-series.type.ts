import type { TransactionSeries } from "../series/entities/transaction-series.entity";

export type DebtorSeries = Pick<
	TransactionSeries,
	"debtorContactId" | "debtorAmount"
>;
