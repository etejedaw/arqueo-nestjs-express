import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";

import { type Transaction } from "../../core/models";
import { TransactionItemsService } from "./transaction-items";

const december = { year: 2026, month: 12 };

const groceries: Transaction = {
	id: "t-groceries",
	sectionId: "s-home",
	description: "Supermercado",
	amount: 98050,
	shareType: null,
	shareValue: null,
	myShare: 49025,
	paid: false,
	paidAt: null,
	sortOrder: 0,
	notes: null,
	series: null,
	installment: null,
	contactId: null,
	splitContactId: null,
	debtor: null,
	items: [
		{
			id: "i-jumbo",
			description: "Jumbo",
			amount: 98050,
			shareType: null,
			shareValue: null,
			myShare: 98050,
			date: "2026-12-08"
		}
	]
};

describe("TransactionItemsService", () => {
	let service: TransactionItemsService;
	let httpTesting: HttpTestingController;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()]
		});
		service = TestBed.inject(TransactionItemsService);
		httpTesting = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		httpTesting.verify();
	});

	it("adds an item and returns the whole row", () => {
		let row: Transaction | undefined;
		service
			.create(december, "t-groceries", {
				description: "Jumbo",
				amount: 98050,
				date: "2026-12-08",
				shareType: null,
				shareValue: null
			})
			.subscribe(value => (row = value));

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/transactions/t-groceries/items"
		);
		expect(request.request.method).toBe("POST");
		expect(request.request.body).toEqual({
			description: "Jumbo",
			amount: 98050,
			date: "2026-12-08",
			shareType: null,
			shareValue: null
		});
		request.flush(groceries);

		expect(row).toEqual(groceries);
	});

	it("patches an item and returns the whole row", () => {
		let row: Transaction | undefined;
		service
			.update(december, "t-groceries", "i-jumbo", {
				shareType: "percent",
				shareValue: 50
			})
			.subscribe(value => (row = value));

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/transactions/t-groceries/items/i-jumbo"
		);
		expect(request.request.method).toBe("PATCH");
		expect(request.request.body).toEqual({
			shareType: "percent",
			shareValue: 50
		});
		request.flush(groceries);

		expect(row?.id).toBe("t-groceries");
	});

	it("deletes an item and completes without a value", () => {
		let emitted: unknown = "nothing";
		service
			.remove(december, "t-groceries", "i-jumbo")
			.subscribe(value => (emitted = value));

		const request = httpTesting.expectOne(
			"/v1/periods/2026/12/transactions/t-groceries/items/i-jumbo"
		);
		expect(request.request.method).toBe("DELETE");
		request.flush(null, { status: 204, statusText: "No Content" });

		expect(emitted).toBeUndefined();
	});
});
