import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { map } from "rxjs";

import {
	type Adjustment,
	type CreateAdjustmentBody,
	type MonthRef,
	type UpdateAdjustmentBody
} from "../../core/models";
import { monthApiUrl } from "../../shared/utils/month-api-url";

@Injectable({ providedIn: "root" })
export class AdjustmentsService {
	private readonly http = inject(HttpClient);

	create(month: MonthRef, body: CreateAdjustmentBody) {
		return this.http.post<Adjustment>(
			`${monthApiUrl(month)}/adjustments`,
			body
		);
	}

	update(month: MonthRef, id: string, body: UpdateAdjustmentBody) {
		return this.http.patch<Adjustment>(
			`${monthApiUrl(month)}/adjustments/${id}`,
			body
		);
	}

	remove(month: MonthRef, id: string) {
		return this.http
			.delete<null>(`${monthApiUrl(month)}/adjustments/${id}`)
			.pipe(map((): void => undefined));
	}
}
