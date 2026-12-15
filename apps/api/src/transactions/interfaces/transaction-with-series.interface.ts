import type { Installment } from "./installment.interface";
import type { MonthDebtor } from "./month-debtor.interface";
import type { TransactionWithShare } from "./transaction-with-share.interface";

export interface TransactionWithSeries extends TransactionWithShare {
	installment: Installment | null;
	splitContactId: string | null;
	debtor: MonthDebtor | null;
}
