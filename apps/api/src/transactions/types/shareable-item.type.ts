import type { TransactionItem } from "../entities/transaction-item.entity";

export type ShareableItem = Pick<
	TransactionItem,
	"amount" | "shareType" | "shareValue"
>;
