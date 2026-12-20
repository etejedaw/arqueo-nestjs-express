import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";

import {
	type ContactSummary,
	type ContactSummaryTotal,
	type MonthRef
} from "../../core/models";
import { monthApiUrl } from "../../shared/utils/month-api-url";

@Injectable({ providedIn: "root" })
export class ContactSummaryService {
	private readonly http = inject(HttpClient);

	list(month: MonthRef) {
		return this.http.get<ContactSummaryTotal[]>(
			`${monthApiUrl(month)}/contact-summaries`
		);
	}

	get(month: MonthRef, contactId: string) {
		return this.http.get<ContactSummary>(
			`${monthApiUrl(month)}/contacts/${contactId}/summary`
		);
	}
}
