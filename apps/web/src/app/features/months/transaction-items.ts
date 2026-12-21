import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { map } from "rxjs";

import {
	type CreateTransactionItemBody,
	type MonthRef,
	type Transaction,
	type UpdateTransactionItemBody
} from "../../core/models";
import { monthApiUrl } from "../../shared/utils/month-api-url";

@Injectable({ providedIn: "root" })
export class TransactionItemsService {
	private readonly http = inject(HttpClient);

	create(
		month: MonthRef,
		transactionId: string,
		body: CreateTransactionItemBody
	) {
		return this.http.post<Transaction>(
			this.itemsUrl(month, transactionId),
			body
		);
	}

	update(
		month: MonthRef,
		transactionId: string,
		itemId: string,
		body: UpdateTransactionItemBody
	) {
		return this.http.patch<Transaction>(
			`${this.itemsUrl(month, transactionId)}/${itemId}`,
			body
		);
	}

	remove(month: MonthRef, transactionId: string, itemId: string) {
		return this.http
			.delete<null>(`${this.itemsUrl(month, transactionId)}/${itemId}`)
			.pipe(map((): void => undefined));
	}

	private itemsUrl(month: MonthRef, transactionId: string) {
		return `${monthApiUrl(month)}/transactions/${transactionId}/items`;
	}
}
