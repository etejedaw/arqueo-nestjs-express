import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { injectContactNames } from "./inject-contact-names";
import { type MonthData } from "./month-view.model";
import {
	contactFixture,
	rowFixture,
	sectionFixture,
	summaryFixture
} from "./testing/month-fixtures";

const URL = "/v1/contacts?scope=all";

function monthData(extra: Partial<MonthData> = {}): MonthData {
	return { summary: summaryFixture(), sections: [], rows: [], ...extra };
}

describe("injectContactNames", () => {
	let httpTesting: HttpTestingController;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()]
		});
		httpTesting = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		httpTesting.verify();
	});

	function setup(initial?: MonthData) {
		const data = signal(initial);
		const names = TestBed.runInInjectionContext(() =>
			injectContactNames(data)
		);
		TestBed.tick();
		return { data, names };
	}

	it("asks for nothing while no section or row has a contact", () => {
		const { data } = setup();
		data.set(
			monthData({ sections: [sectionFixture()], rows: [rowFixture()] })
		);
		TestBed.tick();

		httpTesting.expectNone(URL);
	});

	it("names the contacts of the month, the deactivated ones too", async () => {
		const { names } = setup(
			monthData({
				sections: [sectionFixture({ defaultContactId: "c-prici" })]
			})
		);
		httpTesting
			.expectOne(URL)
			.flush([contactFixture({ deletedAt: "2026-12-02" })]);

		await vi.waitFor(() => expect(names().get("c-prici")).toBe("Prici"));
	});

	it("asks again only when the assigned contacts change and keeps the names meanwhile", async () => {
		const { data, names } = setup(
			monthData({ rows: [rowFixture({ contactId: "c-prici" })] })
		);
		httpTesting.expectOne(URL).flush([contactFixture()]);
		await vi.waitFor(() => expect(names().size).toBe(1));

		data.set(
			monthData({
				rows: [rowFixture({ contactId: "c-prici", paid: true })]
			})
		);
		TestBed.tick();
		httpTesting.expectNone(URL);

		data.set(
			monthData({
				rows: [
					rowFixture({
						contactId: "c-prici",
						splitContactId: "c-juan"
					})
				]
			})
		);
		TestBed.tick();
		expect(names().get("c-prici")).toBe("Prici");
		httpTesting
			.expectOne(URL)
			.flush([
				contactFixture(),
				contactFixture({ id: "c-juan", name: "Juan" })
			]);
		await vi.waitFor(() => expect(names().get("c-juan")).toBe("Juan"));
	});
});
