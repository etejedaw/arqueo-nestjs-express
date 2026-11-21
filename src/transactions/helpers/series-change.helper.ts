import type { TransactionSeries } from "../series/entities/transaction-series.entity";
import {
	InstallmentAlreadySetError,
	TransactionAlreadyInSeriesError
} from "../transactions.errors";
import type { SeriesChange } from "../types/series-change.type";
import type { SeriesFlags } from "../types/series-flags.type";

export function seriesChangeFor(
	transactionId: string,
	series: TransactionSeries | null,
	{ recurring, installment }: SeriesFlags
): SeriesChange {
	if (installment !== undefined) {
		if (series === null) return "startInstallment";
		if (series.kind === "installment")
			throw new InstallmentAlreadySetError(transactionId);
		throw new TransactionAlreadyInSeriesError(transactionId);
	}
	if (recurring === true) {
		if (series === null) return "startRecurring";
		if (series.kind === "installment")
			throw new InstallmentAlreadySetError(transactionId);
		return series.endedAt === null ? "none" : "startRecurring";
	}

	return recurring === false && series !== null ? "end" : "none";
}
