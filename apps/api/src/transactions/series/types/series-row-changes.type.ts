import type { Transaction } from "../../entities/transaction.entity";

export type SeriesRowChanges = Partial<
	Pick<
		Transaction,
		"description" | "amount" | "shareType" | "shareValue" | "contactId"
	>
> & { splitContactId?: string | null };
