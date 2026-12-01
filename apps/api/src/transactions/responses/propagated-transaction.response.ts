import { Expose, Type } from "class-transformer";

import { PropagationResponse } from "./propagation.response";
import { TransactionResponse } from "./transaction.response";

export class PropagatedTransactionResponse extends TransactionResponse {
	@Expose()
	@Type(() => PropagationResponse)
	readonly propagation: PropagationResponse | null;
}
