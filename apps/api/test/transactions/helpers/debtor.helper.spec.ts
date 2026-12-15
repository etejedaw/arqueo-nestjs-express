import {
	debtorDescription,
	debtorOf
} from "../../../src/transactions/helpers/debtor.helper";

const SERIES = { debtorContactId: "prici", debtorAmount: 210_000 };
const NO_DEBTOR = { debtorContactId: null, debtorAmount: null };

describe("debtorOf", () => {
	it("reads the debtor from its row of the month", () => {
		expect(
			debtorOf(SERIES, {
				contactId: "juan",
				amount: 5,
				sectionId: "otros"
			})
		).toEqual({ contactId: "juan", amount: 5, sectionId: "otros" });
	});

	it("falls back to the series, without section, in a month without row", () => {
		expect(debtorOf(SERIES, undefined)).toEqual({
			contactId: "prici",
			amount: 210_000,
			sectionId: null
		});
	});

	it("keeps showing the past rows of a debtor that was removed", () => {
		const past = { contactId: "prici", amount: 5, sectionId: "otros" };

		expect(debtorOf(NO_DEBTOR, past)).toEqual(past);
		expect(debtorOf(NO_DEBTOR, undefined)).toBeNull();
	});
});

describe("debtorDescription", () => {
	it("adds the name of the contact", () => {
		expect(debtorDescription("Ripley", "Prici")).toBe("Ripley Prici");
	});

	it("shortens the description so the whole text fits, without breaking an emoji", () => {
		const text = debtorDescription("🌵".repeat(200), "Prici");

		expect(Array.from(text)).toHaveLength(200);
		expect(text.endsWith("🌵 Prici")).toBe(true);
	});
});
