import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { map } from "rxjs";

import {
	type CreateTransactionBody,
	type MonthRef,
	type PropagatedTransaction,
	type Transaction,
	type TransactionScope,
	type UpdateTransactionBody
} from "../../core/models";
import { monthApiUrl } from "../../shared/utils/month-api-url";

@Injectable({ providedIn: "root" })
export class TransactionsService {
	private readonly http = inject(HttpClient);

	list(month: MonthRef) {
		return this.http.get<Transaction[]>(
			`${monthApiUrl(month)}/transactions`
		);
	}

	create(
		month: MonthRef,
		body: CreateTransactionBody,
		scope: TransactionScope = "this"
	) {
		return this.http.post<PropagatedTransaction>(
			`${monthApiUrl(month)}/transactions`,
			body,
			{ params: { scope } }
		);
	}

	update(
		month: MonthRef,
		id: string,
		body: UpdateTransactionBody,
		scope: TransactionScope = "this"
	) {
		return this.http.patch<PropagatedTransaction>(
			`${monthApiUrl(month)}/transactions/${id}`,
			body,
			{ params: { scope } }
		);
	}

	remove(month: MonthRef, id: string, scope: TransactionScope = "this") {
		return this.http
			.delete<null>(`${monthApiUrl(month)}/transactions/${id}`, {
				params: { scope }
			})
			.pipe(map((): void => undefined));
	}
}
