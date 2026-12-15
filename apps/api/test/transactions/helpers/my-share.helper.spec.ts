import { Transaction } from "../../../src/transactions/entities/transaction.entity";
import { TransactionItem } from "../../../src/transactions/entities/transaction-item.entity";
import {
	calculateItemShare,
	calculateShare,
	isValidShare,
	totalItemShare,
	withMyShare
} from "../../../src/transactions/helpers/my-share.helper";
import type { TransactionSection } from "../../../src/transactions/interfaces/transaction-section.interface";

const MAX = Number.MAX_SAFE_INTEGER;
const TIMESTAMP = new Date("2026-09-01T12:00:00.000Z");
const TRANSACTION_ID = "5d0c8f3e-7a21-4b6e-9f43-2c1d0e9b8a76";
const SECTION: TransactionSection = {
	id: "c4d5e6f7-a8b9-4c0d-8e1f-2a3b4c5d6e7f",
	periodId: "7a1d5c2e-0b3f-4e8a-9c64-1f2d3e4a5b6c",
	code: "hogar",
	type: "expense",
	shareType: "percent",
	shareValue: 50,
	recurringByDefault: false
};

function buildItem(overrides: Partial<TransactionItem> = {}): TransactionItem {
	return Object.assign(new TransactionItem(), {
		id: "1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b",
		transactionId: TRANSACTION_ID,
		description: "Supermercado",
		amount: 45990,
		shareType: null,
		shareValue: null,
		date: "2026-09-03",
		createdAt: TIMESTAMP,
		updatedAt: TIMESTAMP,
		...overrides
	});
}

function buildTransaction(overrides: Partial<Transaction> = {}): Transaction {
	return Object.assign(new Transaction(), {
		id: TRANSACTION_ID,
		sectionId: SECTION.id,
		description: "Arriendo",
		amount: 950000,
		shareType: null,
		shareValue: null,
		paid: false,
		paidAt: null,
		sortOrder: 0,
		notes: null,
		items: [],
		createdAt: TIMESTAMP,
		updatedAt: TIMESTAMP,
		...overrides
	});
}

describe("my share helper", () => {
	describe("isValidShare", () => {
		it.each([
			[null, null],
			["percent", 0],
			["percent", 50],
			["percent", 100],
			["fixed", 0],
			["fixed", 250000],
			["fixed", MAX]
		] as const)("accepts %p with %p", (shareType, shareValue) => {
			expect(isValidShare({ shareType, shareValue })).toBe(true);
		});

		it.each([
			["percent", null],
			["fixed", null],
			[null, 0],
			[null, 50],
			["percent", 101],
			["percent", MAX]
		] as const)("rejects %p with %p", (shareType, shareValue) => {
			expect(isValidShare({ shareType, shareValue })).toBe(false);
		});
	});

	describe("calculateShare with percent", () => {
		it.each([
			[950000, 50, 475000],
			[45990, 50, 22995],
			[1000, 0, 0],
			[1000, 100, 1000],
			[0, 50, 0],
			[-1000, 25, -250]
		])("takes %p percent of %p", (amount, percent, expected) => {
			expect(calculateShare(amount, "percent", percent)).toBe(expected);
		});

		it.each([
			[5, 50, 3],
			[-5, 50, -3],
			[1, 50, 1],
			[-1, 50, -1],
			[101, 50, 51],
			[-101, 50, -51],
			[3, 50, 2],
			[-3, 50, -2]
		])(
			"rounds a half peso of %p at %p percent away from zero",
			(amount, percent, expected) => {
				expect(calculateShare(amount, "percent", percent)).toBe(
					expected
				);
			}
		);

		it.each([
			[149, 1, 1],
			[-149, 1, -1],
			[3, 33, 1],
			[-3, 33, -1],
			[1, 49, 0],
			[-1, 49, 0],
			[999, 33, 330],
			[-999, 33, -330]
		])(
			"rounds the rest of %p at %p percent to the nearest peso",
			(amount, percent, expected) => {
				expect(calculateShare(amount, "percent", percent)).toBe(
					expected
				);
			}
		);

		it("never answers a negative zero", () => {
			expect(Object.is(calculateShare(-1, "percent", 49), 0)).toBe(true);
			expect(Object.is(calculateShare(-1000, "percent", 0), 0)).toBe(
				true
			);
		});

		it.each([
			[MAX, 100, MAX],
			[-MAX, 100, -MAX],
			[MAX, 50, 4503599627370496],
			[-MAX, 50, -4503599627370496],
			[MAX, 1, 90071992547410],
			[MAX, 99, 8917127262193581],
			[-MAX, 33, -2972375754064527],
			[MAX, 0, 0]
		])(
			"is exact for %p at %p percent, where amount times 100 is not a safe integer",
			(amount, percent, expected) => {
				expect(calculateShare(amount, "percent", percent)).toBe(
					expected
				);
			}
		);
	});

	describe("calculateShare with fixed", () => {
		it.each([
			[950000, 300000, 300000],
			[-950000, 300000, -300000],
			[1000, 1000, 1000],
			[1000, 5000, 1000],
			[-1000, 5000, -1000],
			[1000, 0, 0],
			[0, 5000, 0],
			[MAX, MAX, MAX],
			[-MAX, MAX, -MAX],
			[5, MAX, 5],
			[-MAX, 1, -1]
		])(
			"takes the sign of %p and caps %p at its absolute value",
			(amount, shareValue, expected) => {
				expect(calculateShare(amount, "fixed", shareValue)).toBe(
					expected
				);
			}
		);

		it("answers a positive zero for a negative amount with a zero share", () => {
			expect(Object.is(calculateShare(-1000, "fixed", 0), 0)).toBe(true);
		});
	});

	describe("calculateItemShare", () => {
		it.each([45990, -1000, 0, MAX, -MAX])(
			"counts an item of %p without share in full",
			amount => {
				expect(calculateItemShare(buildItem({ amount }))).toBe(amount);
			}
		);

		it("applies the share of the item", () => {
			expect(
				calculateItemShare(
					buildItem({ shareType: "percent", shareValue: 50 })
				)
			).toBe(22995);
			expect(
				calculateItemShare(
					buildItem({
						amount: -45990,
						shareType: "fixed",
						shareValue: 100
					})
				)
			).toBe(-100);
		});
	});

	describe("totalItemShare", () => {
		it("is zero without items", () => {
			expect(totalItemShare([])).toBe(0n);
		});

		it("adds the share of every item, counting an item without share in full", () => {
			expect(
				totalItemShare([
					buildItem({ shareType: "percent", shareValue: 50 }),
					buildItem({ amount: 15990 }),
					buildItem({
						amount: -1000,
						shareType: "fixed",
						shareValue: 300
					})
				])
			).toBe(22995n + 15990n - 300n);
		});

		it("keeps an exact sum beyond the safe integers", () => {
			expect(
				totalItemShare([
					buildItem({ amount: MAX }),
					buildItem({
						amount: -MAX,
						shareType: "fixed",
						shareValue: 0
					}),
					buildItem({ amount: 2 })
				])
			).toBe(BigInt(MAX) + 2n);
		});
	});

	describe("withMyShare", () => {
		it("applies the share of the section to a row without items or share", () => {
			const transaction = buildTransaction();

			expect(withMyShare(transaction, SECTION)).toEqual(
				Object.assign({}, transaction, { items: [], myShare: 475000 })
			);
		});

		it("applies the share of the row over the one of the section", () => {
			expect(
				withMyShare(
					buildTransaction({
						shareType: "fixed",
						shareValue: 300000
					}),
					SECTION
				).myShare
			).toBe(300000);
			expect(
				withMyShare(
					buildTransaction({ shareType: "percent", shareValue: 100 }),
					SECTION
				).myShare
			).toBe(950000);
		});

		it("applies a fixed share of the section capped at the amount", () => {
			expect(
				withMyShare(buildTransaction({ amount: -2000 }), {
					...SECTION,
					shareType: "fixed",
					shareValue: 5000
				}).myShare
			).toBe(-2000);
		});

		it("sums the share of each item and ignores the shares of the row and the section", () => {
			const transaction = buildTransaction({
				amount: 44995,
				shareType: "fixed",
				shareValue: 1,
				items: [
					buildItem({ shareType: "percent", shareValue: 50 }),
					buildItem({ amount: -1000 }),
					buildItem({
						amount: 5,
						shareType: "percent",
						shareValue: 50
					})
				]
			});

			const result = withMyShare(transaction, SECTION);

			expect(result.myShare).toBe(21998);
			expect(result.items.map(item => item.myShare)).toEqual([
				22995, -1000, 3
			]);
		});

		it("counts in full every item without share", () => {
			const transaction = buildTransaction({
				amount: 44990,
				items: [buildItem(), buildItem({ amount: -1000 })]
			});

			expect(withMyShare(transaction, SECTION).myShare).toBe(44990);
		});

		it("rounds each item on its own before summing", () => {
			const transaction = buildTransaction({
				amount: 0,
				items: [
					buildItem({
						amount: 5,
						shareType: "percent",
						shareValue: 50
					}),
					buildItem({
						amount: -5,
						shareType: "percent",
						shareValue: 50
					}),
					buildItem({
						amount: 1,
						shareType: "percent",
						shareValue: 50
					})
				]
			});

			const result = withMyShare(transaction, SECTION);

			expect(result.items.map(item => item.myShare)).toEqual([3, -3, 1]);
			expect(result.myShare).toBe(1);
		});

		it("sums exactly even when a partial sum passes MAX_SAFE_INTEGER", () => {
			const transaction = buildTransaction({
				amount: 2,
				items: [
					buildItem({ amount: MAX }),
					buildItem({ amount: 2 }),
					buildItem({ amount: -MAX })
				]
			});

			expect(withMyShare(transaction, SECTION).myShare).toBe(2);
		});

		it("keeps the fields and the order of the row and its items", () => {
			const first = buildItem({
				id: "aaaaaaaa-0000-4000-8000-000000000001"
			});
			const second = buildItem({
				id: "aaaaaaaa-0000-4000-8000-000000000002",
				date: "2026-09-10"
			});
			const transaction = buildTransaction({
				paid: true,
				paidAt: TIMESTAMP,
				notes: "Con boleta",
				items: [first, second]
			});

			const result = withMyShare(transaction, SECTION);

			expect(result).toMatchObject({
				id: TRANSACTION_ID,
				sectionId: SECTION.id,
				description: "Arriendo",
				paid: true,
				paidAt: TIMESTAMP,
				notes: "Con boleta"
			});
			expect(result.items).toEqual([
				Object.assign({ myShare: 45990 }, first),
				Object.assign({ myShare: 45990 }, second)
			]);
		});
	});
});
