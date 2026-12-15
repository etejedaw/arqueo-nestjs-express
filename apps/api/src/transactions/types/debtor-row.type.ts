import type { Transaction } from "../entities/transaction.entity";

export type DebtorRow = Pick<Transaction, "contactId" | "amount" | "sectionId">;
