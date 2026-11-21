import type { Propagation } from "../series/interfaces/propagation.interface";
import type { TransactionWithSeries } from "./transaction-with-series.interface";

export interface PropagatedTransaction extends TransactionWithSeries {
	propagation: Propagation | null;
}
