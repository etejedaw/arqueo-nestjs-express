import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";

import { type Section, type SectionCode } from "../../core/models";
import { SectionsService } from "./sections";

const december = { year: 2026, month: 12 };

const home: Section = {
	id: "s-home",
	code: "hogar",
	name: "Hogar",
	description: null,
	type: "expense",
	sortOrder: 0,
	countsInTotal: true,
	recurringByDefault: true,
	shareType: "percent",
	shareValue: 50,
	defaultContactId: null
};

describe("SectionsService", () => {
	let service: SectionsService;
	let httpTesting: HttpTestingController;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()]
		});
		service = TestBed.inject(SectionsService);
		httpTesting = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		httpTesting.verify();
	});

	it("lists the sections of a month", () => {
		let sections: Section[] | undefined;
		service.list(december).subscribe(value => (sections = value));

		const request = httpTesting.expectOne("/v1/periods/2026/12/sections");
		expect(request.request.method).toBe("GET");
		request.flush([home]);

		expect(sections).toEqual([home]);
	});

	it("creates a section in the month with the body it gets", () => {
		let created: Section | undefined;
		service
			.create(december, {
				name: "Hogar",
				type: "expense",
				code: "hogar"
			})
			.subscribe(value => (created = value));

		const request = httpTesting.expectOne("/v1/periods/2026/12/sections");
		expect(request.request.method).toBe("POST");
		expect(request.request.body).toEqual({
			name: "Hogar",
			type: "expense",
			code: "hogar"
		});
		request.flush(home);

		expect(created).toEqual(home);
	});

	it("patches only the fields it gets", () => {
		service
			.update(december, "s-home", { countsInTotal: false })
			.subscribe();

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/sections/s-home"
		);
		expect(request.request.method).toBe("PATCH");
		expect(request.request.body).toEqual({ countsInTotal: false });
		request.flush({ ...home, countsInTotal: false });
	});

	it("deletes a section and completes without a value", () => {
		let completed = false;
		let emitted: unknown = "nothing";
		service.remove(december, "s-home").subscribe({
			next: value => (emitted = value),
			complete: () => (completed = true)
		});

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/sections/s-home"
		);
		expect(request.request.method).toBe("DELETE");
		request.flush(null, { status: 204, statusText: "No Content" });

		expect(emitted).toBeUndefined();
		expect(completed).toBe(true);
	});

	it("lists the section codes used in any month", () => {
		const codes: SectionCode[] = [{ code: "hogar", name: "Hogar" }];
		let received: SectionCode[] | undefined;
		service.codes().subscribe(value => (received = value));

		const request = httpTesting.expectOne("/v1/sections/codes");
		expect(request.request.method).toBe("GET");
		request.flush(codes);

		expect(received).toEqual(codes);
	});
});
