import type { Transaction } from "../../entities/transaction.entity";
import type { ExpenseSplit } from "../../splits/entities/expense-split.entity";

export type SeriesRowCopy = Pick<
	Transaction,
	| "sectionId"
	| "seriesId"
	| "installmentNumber"
	| "description"
	| "amount"
	| "shareType"
	| "shareValue"
	| "sortOrder"
	| "notes"
	| "paid"
	| "paidAt"
	| "contactId"
> & { split?: Pick<ExpenseSplit, "contactId"> };
