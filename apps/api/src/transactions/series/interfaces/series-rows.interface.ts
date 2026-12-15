import type { Transaction } from "../../entities/transaction.entity";

export interface SeriesRows {
	current: Transaction | null;
	following: Transaction[];
	periodIds: Set<string>;
}
