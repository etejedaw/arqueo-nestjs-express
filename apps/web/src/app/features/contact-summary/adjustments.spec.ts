import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";

import { type Adjustment } from "../../core/models";
import { AdjustmentsService } from "./adjustments";
import { PRICI_ID } from "./testing/contact-summary-fixtures";

const december = { year: 2026, month: 12 };
const credit: Adjustment = {
	id: "a-credit",
	contactId: PRICI_ID,
	description: "Remanente Crédito",
	amount: 90000,
	sortOrder: 0,
	createdAt: "2026-12-01T12:00:00.000Z",
	updatedAt: "2026-12-01T12:00:00.000Z"
};

describe("AdjustmentsService", () => {
	let httpTesting: HttpTestingController;
	let service: AdjustmentsService;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()]
		});
		httpTesting = TestBed.inject(HttpTestingController);
		service = TestBed.inject(AdjustmentsService);
	});

	afterEach(() => {
		httpTesting.verify();
	});

	it("creates an adjustment for a contact", () => {
		const body = {
			contactId: PRICI_ID,
			description: "Remanente Crédito",
			amount: 90000
		};
		const received = vi.fn();
		service.create(december, body).subscribe(received);

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/adjustments"
		);
		expect(request.request.method).toBe("POST");
		expect(request.request.body).toEqual(body);
		request.flush(credit, { status: 201, statusText: "Created" });

		expect(received).toHaveBeenCalledExactlyOnceWith(credit);
	});

	it("updates only what it receives", () => {
		const received = vi.fn();
		service
			.update(december, "a-credit", { amount: -5000 })
			.subscribe(received);

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/adjustments/a-credit"
		);
		expect(request.request.method).toBe("PATCH");
		expect(request.request.body).toEqual({ amount: -5000 });
		request.flush({ ...credit, amount: -5000 });

		expect(received).toHaveBeenCalledExactlyOnceWith({
			...credit,
			amount: -5000
		});
	});

	it("removes an adjustment without returning a value", () => {
		const received = vi.fn();
		service.remove(december, "a-credit").subscribe(received);

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/adjustments/a-credit"
		);
		expect(request.request.method).toBe("DELETE");
		request.flush(null, { status: 204, statusText: "No Content" });

		expect(received).toHaveBeenCalledExactlyOnceWith(undefined);
	});
});
