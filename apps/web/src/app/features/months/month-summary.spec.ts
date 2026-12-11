import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";

import { type MonthSummary } from "../../core/models";
import { MonthSummaryService } from "./month-summary";

const summary: MonthSummary = {
	sections: [
		{
			id: "s-home",
			code: "hogar",
			name: "Hogar",
			type: "expense",
			countsInTotal: true,
			total: 1072820,
			myShare: 536410,
			rowCount: 4,
			paidCount: 2,
			percentOfIncome: 18.3
		}
	],
	income: 2935000,
	expenses: 1343970,
	balance: 1591030,
	pendingExpenses: 913700,
	balancePercentOfIncome: 54.2
};

describe("MonthSummaryService", () => {
	it("reads the summary of a month with the new fields as they come", () => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()]
		});
		const httpTesting = TestBed.inject(HttpTestingController);
		let received: MonthSummary | undefined;

		TestBed.inject(MonthSummaryService)
			.get({ year: 2026, month: 12 })
			.subscribe(value => (received = value));

		const request = httpTesting.expectOne("/v1/periods/2026/12/summary");
		expect(request.request.method).toBe("GET");
		request.flush(summary);

		expect(received).toEqual(summary);
		httpTesting.verify();
	});
});
