import { Test } from "@nestjs/testing";

import { ContactNotFoundError } from "../../src/contacts/contacts.errors";
import { ContactsService } from "../../src/contacts/contacts.service";
import { SectionsService } from "../../src/sections/sections.service";
import { Transaction } from "../../src/transactions/entities/transaction.entity";
import type { DebtorTarget } from "../../src/transactions/interfaces/debtor-target.interface";
import { TransactionSeries } from "../../src/transactions/series/entities/transaction-series.entity";
import type { SeriesRows } from "../../src/transactions/series/interfaces/series-rows.interface";
import { SeriesService } from "../../src/transactions/series/series.service";
import { TransactionDebtorsService } from "../../src/transactions/transaction-debtors.service";
import {
	InvalidDebtorError,
	TransactionAmountFromItemsError
} from "../../src/transactions/transactions.errors";

const USER_ID = "3f1c2a9e-6b1d-4c3e-9a7f-2d5e8b0c4a11";
const ENDED_AT = new Date("2026-08-31T23:00:00.000Z");
const PERIOD = { id: "sep", userId: USER_ID, year: 2026, month: 9 };
const OCTOBER = { ...PERIOD, id: "oct", month: 10 };
const NOVEMBER = { ...PERIOD, id: "nov", month: 11 };
const PRICI = { id: "prici", name: "Prici" };
const JUAN = { id: "juan", name: "Juan" };
const INCOME = { id: "otros-sep", code: "otros", type: "income" };
const DEBTOR = { contactId: PRICI.id, amount: 210_000, sectionId: INCOME.id };
const EMPTY = { applied: [], skipped: [] };
const IN_OCTOBER = { applied: [{ year: 2026, month: 10 }], skipped: [] };
const IN_NOVEMBER = { applied: [{ year: 2026, month: 11 }], skipped: [] };

function buildSeries(
	overrides: Partial<TransactionSeries> = {}
): TransactionSeries {
	return Object.assign(new TransactionSeries(), {
		id: "ripley",
		userId: USER_ID,
		kind: "installment",
		installmentTotal: 8,
		endedAt: null,
		debtorContactId: null,
		debtorAmount: null,
		debtorSeriesId: null,
		...overrides
	});
}

function buildTwin(overrides: Partial<Transaction> = {}): Transaction {
	return Object.assign(new Transaction(), {
		id: "twin-sep",
		sectionId: INCOME.id,
		seriesId: "ripley-prici",
		description: "Ripley Prici",
		amount: DEBTOR.amount,
		contactId: PRICI.id,
		...overrides
	});
}

function rowsWith(
	current: Transaction | null,
	following: Transaction[] = [],
	periodIds: string[] = []
): SeriesRows {
	return { current, following, periodIds: new Set(periodIds) };
}

describe("TransactionDebtorsService", () => {
	let service: TransactionDebtorsService;
	let twinSeries: TransactionSeries;
	const manager = {
		findOne: jest.fn(),
		exists: jest.fn(),
		maximum: jest.fn(),
		create: jest.fn((entity: new () => object, data: object) =>
			Object.assign(new entity(), data)
		),
		save: jest.fn((entity: unknown) => Promise.resolve(entity)),
		remove: jest.fn()
	};
	const contactsService = { findOne: jest.fn(), lockAssignable: jest.fn() };
	const sectionsService = { findOne: jest.fn() };
	const seriesService = {
		create: jest.fn(),
		lockRowsFrom: jest.fn(),
		findLastPosition: jest.fn(),
		applyToFollowing: jest.fn(),
		copyIntoMonths: jest.fn(),
		removeRows: jest.fn(),
		syncEnd: jest.fn(),
		end: jest.fn()
	};

	beforeEach(async () => {
		jest.clearAllMocks();
		twinSeries = buildSeries({ id: "ripley-prici" });
		manager.findOne.mockResolvedValue(INCOME);
		manager.exists.mockResolvedValue(false);
		manager.maximum.mockResolvedValue(null);
		contactsService.findOne.mockResolvedValue(PRICI);
		contactsService.lockAssignable.mockResolvedValue(PRICI);
		seriesService.create.mockResolvedValue(twinSeries);
		seriesService.lockRowsFrom.mockResolvedValue(rowsWith(null));
		seriesService.findLastPosition.mockResolvedValue(null);
		seriesService.applyToFollowing.mockResolvedValue(EMPTY);
		seriesService.copyIntoMonths.mockResolvedValue(EMPTY);
		seriesService.removeRows.mockResolvedValue(EMPTY);
		const moduleRef = await Test.createTestingModule({
			providers: [
				TransactionDebtorsService,
				{ provide: ContactsService, useValue: contactsService },
				{ provide: SectionsService, useValue: sectionsService },
				{ provide: SeriesService, useValue: seriesService }
			]
		}).compile();

		service = moduleRef.get(TransactionDebtorsService);
	});

	function newTarget(overrides: Partial<DebtorTarget> = {}): DebtorTarget {
		return {
			transaction: Object.assign(new Transaction(), {
				id: "ripley-sep",
				description: "Ripley",
				installmentNumber: 3
			}),
			series: buildSeries(),
			debtorSeries: null,
			period: PERIOD,
			followingMonths: [OCTOBER, NOVEMBER],
			...overrides
		};
	}

	function targetWithDebtor(
		seriesOverrides: Partial<TransactionSeries> = {}
	): DebtorTarget {
		return newTarget({
			series: buildSeries({
				debtorContactId: PRICI.id,
				debtorAmount: DEBTOR.amount,
				debtorSeriesId: twinSeries.id,
				...seriesOverrides
			}),
			debtorSeries: twinSeries
		});
	}

	describe("assign", () => {
		it("starts the series of the debtor with its row at the end of the income section", async () => {
			manager.maximum.mockResolvedValue(4);
			const target = newTarget();

			const propagation = await service.assign(
				manager as never,
				target,
				DEBTOR,
				"this"
			);

			expect(manager.findOne).toHaveBeenCalledWith("Section", {
				where: { id: INCOME.id, periodId: PERIOD.id },
				lock: { mode: "pessimistic_read" }
			});
			expect(seriesService.create).toHaveBeenCalledWith(
				manager,
				USER_ID,
				"installment",
				8
			);
			expect(manager.save).toHaveBeenCalledWith(
				expect.objectContaining({
					sectionId: INCOME.id,
					seriesId: twinSeries.id,
					installmentNumber: 3,
					description: "Ripley Prici",
					amount: DEBTOR.amount,
					contactId: PRICI.id,
					paid: false,
					sortOrder: 5
				})
			);
			expect(target.series).toMatchObject({
				debtorSeriesId: twinSeries.id,
				debtorContactId: PRICI.id,
				debtorAmount: DEBTOR.amount
			});
			expect(seriesService.syncEnd).toHaveBeenCalledWith(
				manager,
				twinSeries,
				{ isCut: false, reopens: true }
			);
			expect(seriesService.copyIntoMonths).not.toHaveBeenCalled();
			expect(propagation).toEqual(EMPTY);
		});

		it("changes the following rows and creates the missing ones with scope=following", async () => {
			const current = buildTwin();
			const october = buildTwin({ id: "twin-oct" });
			seriesService.lockRowsFrom.mockResolvedValue(
				rowsWith(current, [october], [PERIOD.id, OCTOBER.id])
			);
			seriesService.applyToFollowing.mockResolvedValue(IN_OCTOBER);
			seriesService.copyIntoMonths.mockResolvedValue(IN_NOVEMBER);
			const target = targetWithDebtor();

			const propagation = await service.assign(
				manager as never,
				target,
				{ ...DEBTOR, amount: 100 },
				"following"
			);

			expect(seriesService.create).not.toHaveBeenCalled();
			expect(current.amount).toBe(100);
			expect(seriesService.applyToFollowing).toHaveBeenCalledWith(
				manager,
				[october],
				{ contactId: PRICI.id, amount: 100 },
				null
			);
			expect(seriesService.copyIntoMonths).toHaveBeenCalledWith(
				manager,
				current,
				twinSeries,
				PERIOD,
				[NOVEMBER],
				"otros"
			);
			expect(target.series.debtorAmount).toBe(100);
			expect(propagation).toEqual({
				applied: [...IN_OCTOBER.applied, ...IN_NOVEMBER.applied],
				skipped: []
			});
		});

		it("keeps the definition of the series with scope=this", async () => {
			seriesService.lockRowsFrom.mockResolvedValue(rowsWith(buildTwin()));
			const target = targetWithDebtor();

			await service.assign(
				manager as never,
				target,
				{ ...DEBTOR, amount: 100 },
				"this"
			);

			expect(target.series.debtorAmount).toBe(DEBTOR.amount);
			expect(seriesService.syncEnd).toHaveBeenCalledWith(
				manager,
				twinSeries,
				{ isCut: false, reopens: false }
			);
		});

		it("does not check the contact the row already had and keeps its text", async () => {
			const current = buildTwin({ description: "A mano" });
			seriesService.lockRowsFrom.mockResolvedValue(rowsWith(current));

			await service.assign(
				manager as never,
				targetWithDebtor(),
				DEBTOR,
				"this"
			);

			expect(contactsService.findOne).toHaveBeenCalledWith(
				USER_ID,
				PRICI.id,
				manager
			);
			expect(contactsService.lockAssignable).not.toHaveBeenCalled();
			expect(current.description).toBe("A mano");
		});

		it("creates a missing row with the contact of the series without checking it", async () => {
			await service.assign(
				manager as never,
				targetWithDebtor(),
				DEBTOR,
				"this"
			);

			expect(contactsService.lockAssignable).not.toHaveBeenCalled();
			expect(manager.save).toHaveBeenCalledWith(
				expect.objectContaining({ description: "Ripley Prici" })
			);
		});

		it("changes the text with the contact and passes the code of the new section", async () => {
			const current = buildTwin({ sectionId: "bonos-sep" });
			const october = buildTwin({ id: "twin-oct" });
			seriesService.lockRowsFrom.mockResolvedValue(
				rowsWith(current, [october], [PERIOD.id, OCTOBER.id])
			);
			contactsService.lockAssignable.mockResolvedValue(JUAN);

			await service.assign(
				manager as never,
				targetWithDebtor(),
				{ ...DEBTOR, contactId: JUAN.id },
				"following"
			);

			expect(contactsService.lockAssignable).toHaveBeenCalledWith(
				manager,
				USER_ID,
				JUAN.id
			);
			expect(current).toMatchObject({
				description: "Ripley Juan",
				contactId: JUAN.id,
				sectionId: INCOME.id
			});
			expect(seriesService.applyToFollowing).toHaveBeenCalledWith(
				manager,
				[october],
				{
					contactId: JUAN.id,
					amount: DEBTOR.amount,
					description: "Ripley Juan"
				},
				"otros"
			);
		});

		it.each([
			["cut in October", 4, [OCTOBER], true],
			["completed", 8, [OCTOBER, NOVEMBER], false]
		])(
			"copies only into the months of a series %s",
			async (_case, installmentNumber, months, isCut) => {
				seriesService.findLastPosition.mockResolvedValue({
					year: 2026,
					month: 10,
					installmentNumber
				});

				await service.assign(
					manager as never,
					newTarget({ series: buildSeries({ endedAt: ENDED_AT }) }),
					DEBTOR,
					"following"
				);

				expect(seriesService.copyIntoMonths).toHaveBeenCalledWith(
					manager,
					expect.any(Transaction),
					twinSeries,
					PERIOD,
					months,
					"otros"
				);
				expect(seriesService.syncEnd).toHaveBeenCalledWith(
					manager,
					twinSeries,
					{ isCut, reopens: true }
				);
			}
		);

		it("rejects an expense section before writing", async () => {
			manager.findOne.mockResolvedValue({ ...INCOME, type: "expense" });

			await expect(
				service.assign(manager as never, newTarget(), DEBTOR, "this")
			).rejects.toBeInstanceOf(InvalidDebtorError);
			expect(seriesService.create).not.toHaveBeenCalled();
			expect(manager.save).not.toHaveBeenCalled();
		});

		it("lets the sections service answer when the section is not in that month", async () => {
			const notFound = new Error("section not found");
			manager.findOne.mockResolvedValue(null);
			sectionsService.findOne.mockRejectedValue(notFound);

			await expect(
				service.assign(manager as never, newTarget(), DEBTOR, "this")
			).rejects.toBe(notFound);
		});

		it("saves nothing when the new contact cannot be assigned", async () => {
			contactsService.lockAssignable.mockRejectedValue(
				new ContactNotFoundError(PRICI.id)
			);

			await expect(
				service.assign(manager as never, newTarget(), DEBTOR, "this")
			).rejects.toBeInstanceOf(ContactNotFoundError);
			expect(manager.save).not.toHaveBeenCalled();
		});

		it("rejects another amount on a row with items, but accepts the same one", async () => {
			seriesService.lockRowsFrom.mockImplementation(() =>
				Promise.resolve(rowsWith(buildTwin()))
			);
			manager.exists.mockResolvedValue(true);
			const target = targetWithDebtor();

			await expect(
				service.assign(
					manager as never,
					target,
					{ ...DEBTOR, amount: 1 },
					"this"
				)
			).rejects.toBeInstanceOf(TransactionAmountFromItemsError);
			await expect(
				service.assign(manager as never, target, DEBTOR, "this")
			).resolves.toEqual(EMPTY);
		});
	});

	describe("remove", () => {
		const current = buildTwin();
		const october = buildTwin({ id: "twin-oct" });

		beforeEach(() => {
			seriesService.lockRowsFrom.mockResolvedValue(
				rowsWith(current, [october])
			);
		});

		it("does nothing without a debtor series", async () => {
			await expect(
				service.remove(manager as never, newTarget(), "following")
			).resolves.toEqual(EMPTY);
			expect(manager.remove).not.toHaveBeenCalled();
		});

		it("removes only the row of the month with scope=this while others remain", async () => {
			seriesService.findLastPosition.mockResolvedValue(OCTOBER);
			const target = targetWithDebtor();

			await service.remove(manager as never, target, "this");

			expect(manager.remove).toHaveBeenCalledWith([current]);
			expect(seriesService.removeRows).not.toHaveBeenCalled();
			expect(seriesService.end).not.toHaveBeenCalled();
			expect(target.series.debtorContactId).toBe(PRICI.id);
		});

		it.each([
			["the last row with scope=this", "this", null],
			["the following rows with scope=following", "following", PERIOD]
		] as const)(
			"ends the debtor when it removes %s, keeping the link to its series",
			async (_case, scope, last) => {
				seriesService.findLastPosition.mockResolvedValue(last);
				seriesService.removeRows.mockResolvedValue(IN_OCTOBER);
				const target = targetWithDebtor();

				const propagation = await service.remove(
					manager as never,
					target,
					scope
				);

				expect(seriesService.end).toHaveBeenCalledWith(
					manager,
					twinSeries
				);
				expect(target.series).toMatchObject({
					debtorContactId: null,
					debtorAmount: null,
					debtorSeriesId: twinSeries.id
				});
				expect(manager.save).toHaveBeenCalledWith(target.series);
				expect(propagation).toEqual(
					scope === "following" ? IN_OCTOBER : EMPTY
				);
			}
		);
	});

	describe("cutting the original", () => {
		const current = buildTwin();
		const october = buildTwin({ id: "twin-oct" });

		beforeEach(() => {
			seriesService.lockRowsFrom.mockResolvedValue(
				rowsWith(current, [october])
			);
		});

		it("cutFollowing keeps the row of the month and ends the series", async () => {
			seriesService.removeRows.mockResolvedValue(IN_OCTOBER);

			await expect(
				service.cutFollowing(manager as never, PERIOD, twinSeries)
			).resolves.toBe(IN_OCTOBER);
			expect(seriesService.removeRows).toHaveBeenCalledWith(manager, [
				october
			]);
			expect(manager.remove).not.toHaveBeenCalled();
			expect(seriesService.end).toHaveBeenCalledWith(manager, twinSeries);
		});

		it("cutFrom removes the row of the month too and ends the series", async () => {
			await service.cutFrom(manager as never, PERIOD, twinSeries);

			expect(manager.remove).toHaveBeenCalledWith([current, october]);
			expect(seriesService.end).toHaveBeenCalledWith(manager, twinSeries);
		});
	});
});
