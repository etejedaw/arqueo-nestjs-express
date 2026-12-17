import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";

import { type Contact } from "../models";
import { ContactsService } from "./contacts";

const prici: Contact = {
	id: "c-prici",
	name: "Prici",
	createdAt: "2026-12-01T12:00:00.000Z",
	updatedAt: "2026-12-01T12:00:00.000Z",
	deletedAt: null
};

describe("ContactsService", () => {
	let service: ContactsService;
	let httpTesting: HttpTestingController;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()]
		});
		service = TestBed.inject(ContactsService);
		httpTesting = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		httpTesting.verify();
	});

	it("lists only the active contacts by default", () => {
		let contacts: Contact[] | undefined;
		service.list().subscribe(value => (contacts = value));

		const request = httpTesting.expectOne("/v1/contacts?scope=active");
		expect(request.request.method).toBe("GET");
		request.flush([prici]);

		expect(contacts).toEqual([prici]);
	});

	it("lists the deactivated contacts too when asked for all", () => {
		service.list("all").subscribe();

		httpTesting.expectOne("/v1/contacts?scope=all").flush([prici]);
	});

	it("creates a contact with its name", () => {
		let created: Contact | undefined;
		service.create({ name: "Prici" }).subscribe(value => (created = value));

		const request = httpTesting.expectOne("/v1/contacts");
		expect(request.request.method).toBe("POST");
		expect(request.request.body).toEqual({ name: "Prici" });
		request.flush(prici);

		expect(created).toEqual(prici);
	});

	it("renames a contact", () => {
		service.update("c-prici", { name: "Priscila" }).subscribe();

		const request = httpTesting.expectOne("/v1/contacts/c-prici");
		expect(request.request.method).toBe("PATCH");
		expect(request.request.body).toEqual({ name: "Priscila" });
		request.flush({ ...prici, name: "Priscila" });
	});

	it.each(["deactivate", "reactivate"] as const)(
		"%ss a contact without a body or a value",
		action => {
			let emitted: unknown = "nothing";
			service[action]("c-prici").subscribe(value => (emitted = value));

			const request = httpTesting.expectOne(
				`/v1/contacts/c-prici/${action}`
			);
			expect(request.request.method).toBe("PATCH");
			expect(request.request.body).toBeNull();
			request.flush(null, { status: 204, statusText: "No Content" });

			expect(emitted).toBeUndefined();
		}
	);
});
