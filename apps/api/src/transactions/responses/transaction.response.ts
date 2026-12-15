import { Expose, Type } from "class-transformer";

import type { ShareType } from "../types/share-type.type";
import { DebtorResponse } from "./debtor.response";
import { InstallmentResponse } from "./installment.response";
import { SeriesResponse } from "./series.response";
import { TransactionItemResponse } from "./transaction-item.response";

export class TransactionResponse {
	@Expose() readonly id: string;
	@Expose() readonly sectionId: string;
	@Expose() readonly description: string;
	@Expose() readonly amount: number;
	@Expose() readonly shareType: ShareType | null;
	@Expose() readonly shareValue: number | null;
	@Expose() readonly myShare: number;
	@Expose() readonly paid: boolean;
	@Expose() readonly paidAt: Date | null;
	@Expose() readonly sortOrder: number;
	@Expose() readonly notes: string | null;

	@Expose()
	@Type(() => SeriesResponse)
	readonly series: SeriesResponse | null;

	@Expose()
	@Type(() => InstallmentResponse)
	readonly installment: InstallmentResponse | null;

	@Expose() readonly contactId: string | null;
	@Expose() readonly splitContactId: string | null;

	@Expose()
	@Type(() => DebtorResponse)
	readonly debtor: DebtorResponse | null;

	@Expose()
	@Type(() => TransactionItemResponse)
	readonly items: TransactionItemResponse[];
}
