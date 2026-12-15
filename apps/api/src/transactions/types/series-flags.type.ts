import type { UpdateTransactionDto } from "../dto/update-transaction.dto";

export type SeriesFlags = Pick<
	UpdateTransactionDto,
	"recurring" | "installment" | "debtor"
>;
