import { Transaction } from "../../../../src/transactions/entities/transaction.entity";
import {
	completesInstallments,
	exceedsInstallments,
	installmentNumberAt,
	isCarriedInto,
	monthsBetween,
	seriesRowCopy
} from "../../../../src/transactions/series/helpers/series-generation.helper";

const ENDED_AT = new Date("2026-08-31T23:00:00.000Z");
const SERIES_ID = "9e8d7c6b-5a49-4382-a716-05f4e3d2c1b0";
const SECTION_ID = "c4d5e6f7-a8b9-4c0d-8e1f-2a3b4c5d6e7f";
const OPEN_RECURRING = { endedAt: null, installmentTotal: null };
const ENDED_RECURRING = { endedAt: ENDED_AT, installmentTotal: null };
const OPEN_INSTALLMENTS = { endedAt: null, installmentTotal: 8 };

describe("series generation", () => {
	describe("monthsBetween", () => {
		it.each([
			[{ year: 2026, month: 9 }, { year: 2026, month: 9 }, 0],
			[{ year: 2026, month: 9 }, { year: 2026, month: 10 }, 1],
			[{ year: 2026, month: 12 }, { year: 2027, month: 1 }, 1],
			[{ year: 2026, month: 3 }, { year: 2027, month: 2 }, 11],
			[{ year: 2026, month: 9 }, { year: 2026, month: 7 }, -2],
			[{ year: 2027, month: 1 }, { year: 2026, month: 12 }, -1]
		])("counts from %p to %p as %p", (from, to, distance) => {
			expect(monthsBetween(from, to)).toBe(distance);
		});
	});

	describe("installmentNumberAt", () => {
		it("adds the distance in months to the number of the reference row", () => {
			expect(
				installmentNumberAt(
					{ year: 2026, month: 9, installmentNumber: 3 },
					{ year: 2026, month: 10 }
				)
			).toBe(4);
		});

		it("skips the number of a month without the row, as after deleting it only in that month", () => {
			expect(
				installmentNumberAt(
					{ year: 2026, month: 9, installmentNumber: 3 },
					{ year: 2026, month: 11 }
				)
			).toBe(5);
		});

		it("counts across the change of year", () => {
			expect(
				installmentNumberAt(
					{ year: 2026, month: 11, installmentNumber: 1 },
					{ year: 2027, month: 2 }
				)
			).toBe(4);
		});

		it("starts from an intermediate installment", () => {
			expect(
				installmentNumberAt(
					{ year: 2026, month: 9, installmentNumber: 7 },
					{ year: 2026, month: 10 }
				)
			).toBe(8);
		});

		it("has no number for a recurring row", () => {
			expect(
				installmentNumberAt(
					{ year: 2026, month: 9, installmentNumber: null },
					{ year: 2026, month: 12 }
				)
			).toBeNull();
		});
	});

	describe("exceedsInstallments", () => {
		it.each([
			[8, 8, false],
			[7, 8, false],
			[9, 8, true],
			[null, null, false],
			[3, null, false]
		])(
			"tells whether %p goes past a total of %p",
			(number, total, exceeds) => {
				expect(exceedsInstallments(number, total)).toBe(exceeds);
			}
		);
	});

	describe("completesInstallments", () => {
		it.each([
			[8, 8, true],
			[1, 1, true],
			[7, 8, false],
			[9, 8, false],
			[null, null, false]
		])(
			"tells whether %p of %p is the last installment",
			(number, total, completes) => {
				expect(completesInstallments(number, total)).toBe(completes);
			}
		);
	});

	describe("isCarriedInto", () => {
		const target = { year: 2026, month: 10 };
		const previous = { year: 2026, month: 9, installmentNumber: null };

		it("carries an open recurring series", () => {
			expect(isCarriedInto(target, OPEN_RECURRING, previous, false)).toBe(
				true
			);
		});

		it("does not carry an ended series without rows after the month", () => {
			expect(
				isCarriedInto(target, ENDED_RECURRING, previous, false)
			).toBe(false);
		});

		it("carries an ended series into an intermediate month that has rows after it", () => {
			expect(isCarriedInto(target, ENDED_RECURRING, previous, true)).toBe(
				true
			);
		});

		it("carries an installment that is still within the total", () => {
			expect(
				isCarriedInto(
					target,
					OPEN_INSTALLMENTS,
					{ ...previous, installmentNumber: 7 },
					false
				)
			).toBe(true);
		});

		it("does not carry an installment past the total", () => {
			expect(
				isCarriedInto(
					target,
					OPEN_INSTALLMENTS,
					{ ...previous, installmentNumber: 8 },
					false
				)
			).toBe(false);
		});

		it("does not carry an installment that a gap pushes past the total", () => {
			expect(
				isCarriedInto(
					{ year: 2026, month: 11 },
					OPEN_INSTALLMENTS,
					{ ...previous, installmentNumber: 7 },
					false
				)
			).toBe(false);
		});

		it("does not carry an intermediate month whose number would go past the total", () => {
			expect(
				isCarriedInto(
					target,
					{ endedAt: ENDED_AT, installmentTotal: 8 },
					{ ...previous, installmentNumber: 8 },
					true
				)
			).toBe(false);
		});
	});

	describe("seriesRowCopy", () => {
		it("copies what the row repeats, unpaid and in the given section, number and position", () => {
			const row = Object.assign(new Transaction(), {
				id: "5d0c8f3e-7a21-4b6e-9f43-2c1d0e9b8a76",
				sectionId: "d5e6f7a8-b9c0-4d1e-8f2a-3b4c5d6e7f80",
				seriesId: SERIES_ID,
				installmentNumber: 3,
				description: "CMR",
				amount: 45_990,
				shareType: "fixed",
				shareValue: 20_000,
				sortOrder: 4,
				notes: "Cuotas sin interés",
				paid: true,
				paidAt: ENDED_AT,
				items: [],
				contactId: "c1",
				split: { id: "s1", contactId: "c2" }
			});

			expect(seriesRowCopy(row, SECTION_ID, 4, 7)).toEqual({
				sectionId: SECTION_ID,
				seriesId: SERIES_ID,
				installmentNumber: 4,
				description: "CMR",
				amount: 45_990,
				shareType: "fixed",
				shareValue: 20_000,
				sortOrder: 7,
				notes: "Cuotas sin interés",
				paid: false,
				paidAt: null,
				contactId: "c1",
				split: { contactId: "c2" }
			});
		});
	});
});
