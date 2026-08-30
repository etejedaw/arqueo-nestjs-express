import { Expose } from "class-transformer";

import type { ShareType } from "../types/share-type.type";

export class TransactionItemResponse {
	@Expose() readonly id: string;
	@Expose() readonly description: string;
	@Expose() readonly amount: number;
	@Expose() readonly shareType: ShareType | null;
	@Expose() readonly shareValue: number | null;
	@Expose() readonly myShare: number;
	@Expose() readonly date: string;
}
