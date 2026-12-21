import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";

import { type MonthRef, type MonthSummary } from "../../core/models";
import { monthApiUrl } from "../../shared/utils/month-api-url";

@Injectable({ providedIn: "root" })
export class MonthSummaryService {
	private readonly http = inject(HttpClient);

	get(month: MonthRef) {
		return this.http.get<MonthSummary>(`${monthApiUrl(month)}/summary`);
	}
}
