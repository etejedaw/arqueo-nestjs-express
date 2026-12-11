import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";

import { type Period } from "../../core/models";
import { PeriodsService } from "./periods";

const december: Period = { id: "p-12", year: 2026, month: 12 };

describe("PeriodsService", () => {
	let service: PeriodsService;
	let httpTesting: HttpTestingController;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()]
		});
		service = TestBed.inject(PeriodsService);
		httpTesting = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		httpTesting.verify();
	});

	it("lists the months of the user", () => {
		let periods: Period[] | undefined;
		service.list().subscribe(value => (periods = value));

		const request = httpTesting.expectOne("/v1/periods");
		expect(request.request.method).toBe("GET");
		request.flush([december]);

		expect(periods).toEqual([december]);
	});

	it("creates a month with only its year and number", () => {
		let created: Period | undefined;
		service
			.create({ year: 2026, month: 12 })
			.subscribe(value => (created = value));

		const request = httpTesting.expectOne("/v1/periods");
		expect(request.request.method).toBe("POST");
		expect(request.request.body).toEqual({ year: 2026, month: 12 });
		request.flush(december);

		expect(created).toEqual(december);
	});
});
