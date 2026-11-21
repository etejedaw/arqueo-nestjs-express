import type { Installment } from "./installment.interface";
import type { TransactionWithShare } from "./transaction-with-share.interface";

export interface TransactionWithSeries extends TransactionWithShare {
	installment: Installment | null;
}
