import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { map } from "rxjs";

import { environment } from "../../../environments/environment";
import {
	type Contact,
	type ContactScope,
	type CreateContactBody,
	type UpdateContactBody
} from "../models";

@Injectable({ providedIn: "root" })
export class ContactsService {
	private readonly http = inject(HttpClient);
	private readonly baseUrl = `${environment.apiUrl}/contacts`;

	list(scope: ContactScope = "active") {
		return this.http.get<Contact[]>(this.baseUrl, { params: { scope } });
	}

	create(body: CreateContactBody) {
		return this.http.post<Contact>(this.baseUrl, body);
	}

	update(id: string, body: UpdateContactBody) {
		return this.http.patch<Contact>(`${this.baseUrl}/${id}`, body);
	}

	deactivate(id: string) {
		return this.http
			.patch<null>(`${this.baseUrl}/${id}/deactivate`, null)
			.pipe(map((): void => undefined));
	}

	reactivate(id: string) {
		return this.http
			.patch<null>(`${this.baseUrl}/${id}/reactivate`, null)
			.pipe(map((): void => undefined));
	}
}
