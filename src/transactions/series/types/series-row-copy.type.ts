import type { Transaction } from "../../entities/transaction.entity";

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
>;
