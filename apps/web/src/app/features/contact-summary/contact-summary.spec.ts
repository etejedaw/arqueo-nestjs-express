import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";

import { ContactSummaryService } from "./contact-summary";
import { PRICI_ID, summaryFixture } from "./testing/contact-summary-fixtures";

const december = { year: 2026, month: 12 };

describe("ContactSummaryService", () => {
	let httpTesting: HttpTestingController;
	let service: ContactSummaryService;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()]
		});
		httpTesting = TestBed.inject(HttpTestingController);
		service = TestBed.inject(ContactSummaryService);
	});

	afterEach(() => {
		httpTesting.verify();
	});

	it("lists the totals of the contacts of a month", () => {
		const { contact, total } = summaryFixture();
		const received = vi.fn();
		service.list(december).subscribe(received);

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/contact-summaries"
		);
		expect(request.request.method).toBe("GET");
		request.flush([{ contact, total }]);

		expect(received).toHaveBeenCalledExactlyOnceWith([{ contact, total }]);
	});

	it("reads the summary of a contact as it comes", () => {
		const received = vi.fn();
		service.get(december, PRICI_ID).subscribe(received);

		const request = httpTesting.expectOne(
			`/v1/periods/2026/12/contacts/${PRICI_ID}/summary`
		);
		expect(request.request.method).toBe("GET");
		request.flush(summaryFixture());

		expect(received).toHaveBeenCalledExactlyOnceWith(summaryFixture());
	});
});
