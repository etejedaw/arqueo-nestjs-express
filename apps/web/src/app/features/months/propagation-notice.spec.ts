import { propagationNotice } from "./propagation-notice";

describe("propagationNotice", () => {
	it("says nothing when the change reached every month or none", () => {
		expect(propagationNotice(null)).toBeNull();
		expect(
			propagationNotice({
				applied: [{ year: 2027, month: 1 }],
				skipped: []
			})
		).toBeNull();
	});

	it("names the one month that was skipped", () => {
		expect(
			propagationNotice({
				applied: [],
				skipped: [{ year: 2027, month: 2 }]
			})
		).toBe("No se aplicó en febrero 2027: ese mes no tiene la sección.");
	});

	it("lists every skipped month in Spanish", () => {
		expect(
			propagationNotice({
				applied: [],
				skipped: [
					{ year: 2027, month: 1 },
					{ year: 2027, month: 3 }
				]
			})
		).toBe(
			"No se aplicó en enero 2027 y marzo 2027: esos meses no tienen la sección."
		);
	});
});
