import type { UpdateTransactionDto } from "../dto/update-transaction.dto";

export type TransactionChanges = Omit<
	UpdateTransactionDto,
	"recurring" | "installment" | "debtor"
>;
