import { seriesChangeFor } from "../../../src/transactions/helpers/series-change.helper";
import { TransactionSeries } from "../../../src/transactions/series/entities/transaction-series.entity";
import {
	InstallmentAlreadySetError,
	TransactionAlreadyInSeriesError
} from "../../../src/transactions/transactions.errors";

const TRANSACTION_ID = "5d0c8f3e-7a21-4b6e-9f43-2c1d0e9b8a76";
const ENDED_AT = new Date("2026-08-31T23:00:00.000Z");
const INSTALLMENT = { number: 1, total: 12 };

function buildSeries(overrides: Partial<TransactionSeries>): TransactionSeries {
	return Object.assign(new TransactionSeries(), {
		id: "9e8d7c6b-5a49-4382-a716-05f4e3d2c1b0",
		kind: "recurring",
		installmentTotal: null,
		endedAt: null,
		...overrides
	});
}

const OPEN_RECURRING = buildSeries({});
const ENDED_RECURRING = buildSeries({ endedAt: ENDED_AT });
const OPEN_INSTALLMENTS = buildSeries({
	kind: "installment",
	installmentTotal: 12
});
const ENDED_INSTALLMENTS = buildSeries({
	kind: "installment",
	installmentTotal: 12,
	endedAt: ENDED_AT
});

describe("seriesChangeFor", () => {
	describe("recurring: true", () => {
		it("starts a recurring series for a row without series", () => {
			expect(
				seriesChangeFor(TRANSACTION_ID, null, { recurring: true })
			).toBe("startRecurring");
		});

		it("starts a new recurring series for a row whose series ended", () => {
			expect(
				seriesChangeFor(TRANSACTION_ID, ENDED_RECURRING, {
					recurring: true
				})
			).toBe("startRecurring");
		});

		it("changes nothing for a row of an open recurring series", () => {
			expect(
				seriesChangeFor(TRANSACTION_ID, OPEN_RECURRING, {
					recurring: true
				})
			).toBe("none");
		});

		it.each([OPEN_INSTALLMENTS, ENDED_INSTALLMENTS])(
			"throws InstallmentAlreadySetError for an installment",
			series => {
				expect(() =>
					seriesChangeFor(TRANSACTION_ID, series, { recurring: true })
				).toThrow(InstallmentAlreadySetError);
			}
		);
	});

	describe("installment", () => {
		it("starts an installment series for a row without series", () => {
			expect(
				seriesChangeFor(TRANSACTION_ID, null, {
					installment: INSTALLMENT
				})
			).toBe("startInstallment");
		});

		it("starts it even when recurring: false comes along", () => {
			expect(
				seriesChangeFor(TRANSACTION_ID, null, {
					recurring: false,
					installment: INSTALLMENT
				})
			).toBe("startInstallment");
		});

		it.each([OPEN_INSTALLMENTS, ENDED_INSTALLMENTS])(
			"throws InstallmentAlreadySetError for a row that already is an installment",
			series => {
				expect(() =>
					seriesChangeFor(TRANSACTION_ID, series, {
						installment: INSTALLMENT
					})
				).toThrow(InstallmentAlreadySetError);
			}
		);

		it.each([OPEN_RECURRING, ENDED_RECURRING])(
			"throws TransactionAlreadyInSeriesError for a row of a recurring series",
			series => {
				expect(() =>
					seriesChangeFor(TRANSACTION_ID, series, {
						installment: INSTALLMENT
					})
				).toThrow(TransactionAlreadyInSeriesError);
			}
		);
	});

	describe("recurring: false", () => {
		it.each([
			OPEN_RECURRING,
			ENDED_RECURRING,
			OPEN_INSTALLMENTS,
			ENDED_INSTALLMENTS
		])("ends the series of a row of any series", series => {
			expect(
				seriesChangeFor(TRANSACTION_ID, series, { recurring: false })
			).toBe("end");
		});

		it("changes nothing for a row without series", () => {
			expect(
				seriesChangeFor(TRANSACTION_ID, null, { recurring: false })
			).toBe("none");
		});
	});

	it("changes nothing without recurring nor installment", () => {
		expect(seriesChangeFor(TRANSACTION_ID, OPEN_RECURRING, {})).toBe(
			"none"
		);
		expect(seriesChangeFor(TRANSACTION_ID, null, {})).toBe("none");
	});
});
