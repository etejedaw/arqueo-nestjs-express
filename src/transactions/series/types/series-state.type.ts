import type { TransactionSeries } from "../entities/transaction-series.entity";

export type SeriesState = Pick<
	TransactionSeries,
	"endedAt" | "installmentTotal"
>;
