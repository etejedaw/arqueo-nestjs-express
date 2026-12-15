import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";

import { ContactNotFoundError } from "../../src/contacts/contacts.errors";
import { ContactsService } from "../../src/contacts/contacts.service";
import { SectionsService } from "../../src/sections/sections.service";
import { Transaction } from "../../src/transactions/entities/transaction.entity";
import { TransactionItem } from "../../src/transactions/entities/transaction-item.entity";
import type { TransactionSection } from "../../src/transactions/interfaces/transaction-section.interface";
import { TransactionSeries } from "../../src/transactions/series/entities/transaction-series.entity";
import type { LockedSeries } from "../../src/transactions/series/interfaces/locked-series.interface";
import { SeriesService } from "../../src/transactions/series/series.service";
import { SplitsService } from "../../src/transactions/splits/splits.service";
import { TransactionDebtorsService } from "../../src/transactions/transaction-debtors.service";
import {
	InstallmentAlreadySetError,
	InvalidDebtorError,
	InvalidShareError,
	TransactionAlreadyInSeriesError,
	TransactionAmountFromItemsError,
	TransactionNotFoundError,
	TransactionSeriesChangedError
} from "../../src/transactions/transactions.errors";
import { TransactionsService } from "../../src/transactions/transactions.service";

const PERIOD_ID = "7a1d5c2e-0b3f-4e8a-9c64-1f2d3e4a5b6c";
const SECTION_ID = "c4d5e6f7-a8b9-4c0d-8e1f-2a3b4c5d6e7f";
const OTHER_SECTION_ID = "d5e6f7a8-b9c0-4d1e-8f2a-3b4c5d6e7f80";
const TRANSACTION_ID = "5d0c8f3e-7a21-4b6e-9f43-2c1d0e9b8a76";
const ITEM_ID = "1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b";
const TIMESTAMP = new Date("2026-09-01T12:00:00.000Z");
const PAID_AT = new Date("2026-08-20T15:30:00.000Z");
const NOW = new Date("2026-09-05T22:10:00.000Z");
const PERIOD = {
	id: PERIOD_ID,
	userId: "3f1c2a9e-6b1d-4c3e-9a7f-2d5e8b0c4a11",
	year: 2026,
	month: 9
};

const SERIES_ID = "9e8d7c6b-5a49-4382-a716-05f4e3d2c1b0";
const FOLLOWING_ID = "2c3d4e5f-6071-4829-9bac-1d2e3f4a5b6c";
const OCTOBER = {
	...PERIOD,
	id: "8b2e6d3f-1c4a-4f9b-8d75-2a3e4f5b6c7d",
	month: 10
};
const PROPAGATION = { applied: [{ year: 2026, month: 10 }], skipped: [] };
const DEBTOR_PROPAGATION = {
	applied: [{ year: 2026, month: 11 }],
	skipped: []
};
const CONTACT_ID = "aa11bb22-cc33-4d44-8e55-ff6677889900";
const DEBTOR = {
	contactId: CONTACT_ID,
	amount: 210_000,
	sectionId: OTHER_SECTION_ID
};
const NEW_SERIES = buildSeries({
	id: "aa0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d"
});

function buildSeries(overrides: Partial<TransactionSeries>): TransactionSeries {
	return Object.assign(new TransactionSeries(), {
		id: SERIES_ID,
		userId: PERIOD.userId,
		kind: "recurring",
		installmentTotal: null,
		endedAt: null,
		...overrides
	});
}

function lockedSeries(series: TransactionSeries): LockedSeries {
	return { series, debtorSeries: null };
}

const SECTION: TransactionSection = {
	id: SECTION_ID,
	periodId: PERIOD_ID,
	code: "hogar",
	type: "expense",
	shareType: "percent",
	shareValue: 50,
	recurringByDefault: false
};

function buildTransaction(overrides: Partial<Transaction> = {}): Transaction {
	return Object.assign(new Transaction(), {
		id: TRANSACTION_ID,
		sectionId: SECTION_ID,
		section: SECTION,
		description: "Arriendo",
		amount: 950000,
		shareType: null,
		shareValue: null,
		paid: false,
		paidAt: null,
		sortOrder: 0,
		notes: null,
		contactId: null,
		items: [],
		createdAt: TIMESTAMP,
		updatedAt: TIMESTAMP,
		...overrides
	});
}

function buildLockedTransaction(
	overrides: Partial<Transaction> = {}
): Transaction {
	const transaction = buildTransaction(overrides);
	Reflect.deleteProperty(transaction, "section");
	Reflect.deleteProperty(transaction, "items");

	return transaction;
}

interface QueryBuilderMock {
	select: jest.Mock<QueryBuilderMock>;
	orWhere: jest.Mock<QueryBuilderMock>;
	innerJoin: jest.Mock<QueryBuilderMock>;
	innerJoinAndSelect: jest.Mock<QueryBuilderMock>;
	leftJoinAndSelect: jest.Mock<QueryBuilderMock>;
	where: jest.Mock<QueryBuilderMock>;
	andWhere: jest.Mock<QueryBuilderMock>;
	orderBy: jest.Mock<QueryBuilderMock>;
	addOrderBy: jest.Mock<QueryBuilderMock>;
	setLock: jest.Mock<QueryBuilderMock>;
	getOne: jest.Mock<Promise<Transaction | null>>;
	getMany: jest.Mock<Promise<Transaction[]>>;
}

function createQueryBuilderMock(): QueryBuilderMock {
	const builder: QueryBuilderMock = {
		select: jest.fn(() => builder),
		orWhere: jest.fn(() => builder),
		innerJoin: jest.fn(() => builder),
		innerJoinAndSelect: jest.fn(() => builder),
		leftJoinAndSelect: jest.fn(() => builder),
		where: jest.fn(() => builder),
		andWhere: jest.fn(() => builder),
		orderBy: jest.fn(() => builder),
		addOrderBy: jest.fn(() => builder),
		setLock: jest.fn(() => builder),
		getOne: jest.fn(() => Promise.resolve(null)),
		getMany: jest.fn(() => Promise.resolve([]))
	};

	return builder;
}

function assignDefined(target: object, ...sources: object[]): object {
	for (const source of sources)
		for (const [key, value] of Object.entries(source))
			if (value !== undefined) Reflect.set(target, key, value);

	return target;
}

function createManagerMock() {
	const lockBuilder = createQueryBuilderMock();
	const readBuilder = createQueryBuilderMock();
	const manager = {
		lockBuilder,
		readBuilder,
		transaction: jest.fn(),
		createQueryBuilder: jest.fn(),
		findOne: jest.fn(() => Promise.resolve<unknown>(SECTION)),
		findOneOrFail: jest.fn(() => Promise.resolve<unknown>(SECTION)),
		exists: jest.fn(() => Promise.resolve(false)),
		maximum: jest.fn(() => Promise.resolve<number | null>(null)),
		create: jest.fn((entity: new () => object, data: object) =>
			Object.assign(new entity(), data)
		),
		merge: jest.fn((_entity: unknown, target: object, source: object) =>
			assignDefined(target, source)
		),
		save: jest.fn((entity: { id?: string }) => {
			entity.id ??= TRANSACTION_ID;
			return Promise.resolve(entity);
		}),
		remove: jest.fn(() => Promise.resolve())
	};
	manager.transaction.mockImplementation(
		(work: (transactionManager: typeof manager) => Promise<unknown>) =>
			work(manager)
	);
	manager.createQueryBuilder.mockReturnValue(readBuilder);

	return manager;
}

describe("TransactionsService", () => {
	let service: TransactionsService;
	let manager: ReturnType<typeof createManagerMock>;
	let sectionsService: { findOne: jest.Mock };
	let splitsService: { findAll: jest.Mock; replace: jest.Mock };
	let debtorsService: Record<
		"assign" | "remove" | "cutFollowing" | "cutFrom",
		jest.Mock
	>;
	let contactsService: { lockAssignable: jest.Mock };
	let seriesService: Record<
		| "carryIntoPeriod"
		| "create"
		| "lock"
		| "end"
		| "endIfCompleted"
		| "lockMonthsFrom"
		| "copyIntoMonths"
		| "applyToFollowing"
		| "removeRows",
		jest.Mock
	>;

	beforeEach(async () => {
		manager = createManagerMock();
		sectionsService = { findOne: jest.fn() };
		splitsService = {
			findAll: jest.fn().mockResolvedValue([]),
			replace: jest.fn().mockResolvedValue(undefined)
		};
		debtorsService = {
			assign: jest.fn().mockResolvedValue(DEBTOR_PROPAGATION),
			remove: jest.fn().mockResolvedValue(DEBTOR_PROPAGATION),
			cutFollowing: jest.fn().mockResolvedValue(DEBTOR_PROPAGATION),
			cutFrom: jest.fn().mockResolvedValue(undefined)
		};
		contactsService = {
			lockAssignable: jest.fn().mockResolvedValue({ id: CONTACT_ID })
		};
		seriesService = {
			carryIntoPeriod: jest.fn().mockResolvedValue(undefined),
			create: jest.fn().mockResolvedValue(NEW_SERIES),
			lock: jest.fn().mockResolvedValue(null),
			end: jest.fn().mockResolvedValue(undefined),
			endIfCompleted: jest.fn().mockResolvedValue(undefined),
			lockMonthsFrom: jest.fn().mockResolvedValue([OCTOBER]),
			copyIntoMonths: jest.fn().mockResolvedValue(PROPAGATION),
			applyToFollowing: jest.fn().mockResolvedValue(PROPAGATION),
			removeRows: jest.fn().mockResolvedValue(PROPAGATION)
		};

		const moduleRef = await Test.createTestingModule({
			providers: [
				TransactionsService,
				{
					provide: getRepositoryToken(Transaction),
					useValue: { manager }
				},
				{ provide: SectionsService, useValue: sectionsService },
				{ provide: SeriesService, useValue: seriesService },
				{ provide: SplitsService, useValue: splitsService },
				{
					provide: TransactionDebtorsService,
					useValue: debtorsService
				},
				{ provide: ContactsService, useValue: contactsService }
			]
		}).compile();

		service = moduleRef.get(TransactionsService);
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	function givenLocked(overrides: Partial<Transaction> = {}): Transaction {
		const transaction = buildLockedTransaction(overrides);
		manager.lockBuilder.getOne.mockResolvedValue(transaction);
		manager.createQueryBuilder.mockReturnValueOnce(manager.lockBuilder);

		return transaction;
	}

	function givenStored(overrides: Partial<Transaction> = {}): Transaction {
		const transaction = buildTransaction(overrides);
		manager.readBuilder.getOne.mockResolvedValue(transaction);

		return transaction;
	}

	function givenSectionMissing(): Error {
		const notFound = new Error("section not found");
		manager.findOne.mockResolvedValue(null);
		sectionsService.findOne.mockRejectedValue(notFound);

		return notFound;
	}

	function savedTransaction(): Transaction {
		const [[saved]] = manager.save.mock.calls as unknown as [[Transaction]];

		return saved;
	}

	function useClockAt(now: Date): void {
		jest.useFakeTimers({ now, doNotFake: ["nextTick", "setImmediate"] });
	}

	describe("findAllByPeriod", () => {
		it("reads every row of the month with its section and items in order", async () => {
			const builder = manager.readBuilder;
			builder.getMany.mockResolvedValue([buildTransaction()]);

			await service.findAllByPeriod(PERIOD_ID);

			expect(manager.createQueryBuilder).toHaveBeenCalledWith(
				Transaction,
				"transaction"
			);
			expect(builder.innerJoinAndSelect).toHaveBeenCalledWith(
				"transaction.section",
				"section"
			);
			expect(builder.leftJoinAndSelect).toHaveBeenCalledWith(
				"transaction.items",
				"item"
			);
			expect(builder.where).toHaveBeenCalledWith(
				"section.periodId = :periodId",
				{ periodId: PERIOD_ID }
			);
			expect(builder.orderBy).toHaveBeenCalledWith(
				"transaction.sortOrder",
				"ASC"
			);
			expect(builder.addOrderBy.mock.calls).toEqual([
				["transaction.createdAt", "ASC"],
				["transaction.id", "ASC"],
				["item.date", "ASC"],
				["item.createdAt", "ASC"],
				["item.id", "ASC"]
			]);
			expect(manager.transaction).not.toHaveBeenCalled();
		});

		it("adds my share to each row and each item", async () => {
			manager.readBuilder.getMany.mockResolvedValue([
				buildTransaction(),
				buildTransaction({
					amount: 45990,
					items: [
						Object.assign(new TransactionItem(), {
							id: ITEM_ID,
							amount: 45990,
							shareType: "percent",
							shareValue: 50
						})
					]
				})
			]);

			const transactions = await service.findAllByPeriod(PERIOD_ID);

			expect(
				transactions.map(transaction => transaction.myShare)
			).toEqual([475000, 22995]);
			expect(transactions[1].items[0].myShare).toBe(22995);
		});

		it("answers an empty month with an empty list", async () => {
			await expect(service.findAllByPeriod(PERIOD_ID)).resolves.toEqual(
				[]
			);
		});

		it("reads through the given manager", async () => {
			const otherManager = createManagerMock();
			otherManager.readBuilder.getMany.mockResolvedValue([
				buildTransaction()
			]);

			const transactions = await service.findAllByPeriod(
				PERIOD_ID,
				otherManager as never
			);

			expect(transactions.map(({ myShare }) => myShare)).toEqual([
				475000
			]);
			expect(otherManager.createQueryBuilder).toHaveBeenCalledWith(
				Transaction,
				"transaction"
			);
			expect(manager.createQueryBuilder).not.toHaveBeenCalled();
		});
	});

	describe("findOne", () => {
		it("returns the row of that month with my share", async () => {
			givenStored({ shareType: "fixed", shareValue: 300000 });

			const transaction = await service.findOne(
				PERIOD_ID,
				TRANSACTION_ID
			);

			expect(transaction.myShare).toBe(300000);
			expect(manager.readBuilder.where).toHaveBeenCalledWith(
				"section.periodId = :periodId",
				{ periodId: PERIOD_ID }
			);
			expect(manager.readBuilder.andWhere).toHaveBeenCalledWith(
				"transaction.id = :id",
				{ id: TRANSACTION_ID }
			);
		});

		it("reads with the given manager", async () => {
			const other = createManagerMock();
			other.readBuilder.getOne.mockResolvedValue(buildTransaction());

			await service.findOne(PERIOD_ID, TRANSACTION_ID, other as never);

			expect(other.createQueryBuilder).toHaveBeenCalledTimes(1);
			expect(manager.createQueryBuilder).not.toHaveBeenCalled();
		});

		it("throws TransactionNotFoundError when the row is not in that month", async () => {
			await expect(
				service.findOne(PERIOD_ID, TRANSACTION_ID)
			).rejects.toBeInstanceOf(TransactionNotFoundError);
		});
	});

	describe("lockForUpdate", () => {
		it("locks only the row, looked up within the month", async () => {
			const transaction = buildLockedTransaction();
			manager.readBuilder.getOne.mockResolvedValue(transaction);

			await expect(
				service.lockForUpdate(
					manager as never,
					PERIOD_ID,
					TRANSACTION_ID
				)
			).resolves.toBe(transaction);
			const builder = manager.readBuilder;
			expect(builder.innerJoin).toHaveBeenCalledWith(
				"transaction.section",
				"section"
			);
			expect(builder.where).toHaveBeenCalledWith("transaction.id = :id", {
				id: TRANSACTION_ID
			});
			expect(builder.andWhere).toHaveBeenCalledWith(
				"section.periodId = :periodId",
				{ periodId: PERIOD_ID }
			);
			expect(builder.setLock).toHaveBeenCalledWith(
				"pessimistic_write",
				undefined,
				["transaction"]
			);
		});

		it("throws TransactionNotFoundError when the row is not in that month", async () => {
			await expect(
				service.lockForUpdate(
					manager as never,
					PERIOD_ID,
					TRANSACTION_ID
				)
			).rejects.toBeInstanceOf(TransactionNotFoundError);
		});
	});

	describe("create", () => {
		const input = {
			sectionId: SECTION_ID,
			description: "Arriendo",
			amount: 950000
		};

		it("locks the section for share in the transaction that inserts the row", async () => {
			const stored = givenStored();

			await expect(service.create(PERIOD, input)).resolves.toEqual(
				Object.assign({}, stored, {
					myShare: 475000,
					installment: null,
					splitContactId: null,
					debtor: null,
					propagation: null
				})
			);
			expect(manager.transaction).toHaveBeenCalledTimes(1);
			expect(manager.findOne).toHaveBeenCalledWith("Section", {
				where: { id: SECTION_ID, periodId: PERIOD_ID },
				lock: { mode: "pessimistic_read" }
			});
			expect(manager.findOne.mock.invocationCallOrder[0]).toBeLessThan(
				manager.save.mock.invocationCallOrder[0]
			);
			expect(sectionsService.findOne).not.toHaveBeenCalled();
		});

		it("inserts the row with nulls and no payment date by default", async () => {
			givenStored();

			await service.create(PERIOD, input);

			expect(manager.create).toHaveBeenCalledWith(Transaction, {
				...input,
				sortOrder: 0,
				shareType: null,
				shareValue: null,
				notes: null,
				paidAt: null,
				seriesId: null,
				installmentNumber: null,
				contactId: null
			});
			expect(savedTransaction()).toBeInstanceOf(Transaction);
		});

		it("puts a row without sort order after the last one of its section", async () => {
			givenStored();
			manager.maximum.mockResolvedValue(4);

			await service.create(PERIOD, input);

			expect(manager.maximum).toHaveBeenCalledWith(
				Transaction,
				"sortOrder",
				{ sectionId: SECTION_ID }
			);
			expect(savedTransaction().sortOrder).toBe(5);
		});

		it("keeps the given sort order without reading the last one", async () => {
			givenStored();

			await service.create(PERIOD, { ...input, sortOrder: 0 });

			expect(savedTransaction().sortOrder).toBe(0);
			expect(manager.maximum).not.toHaveBeenCalled();
		});

		it("rereads the inserted row within the month in the same transaction", async () => {
			givenStored();

			await service.create(PERIOD, input);

			expect(manager.readBuilder.andWhere).toHaveBeenCalledWith(
				"transaction.id = :id",
				{ id: TRANSACTION_ID }
			);
			expect(manager.readBuilder.where).toHaveBeenCalledWith(
				"section.periodId = :periodId",
				{ periodId: PERIOD_ID }
			);
		});

		it("keeps the given optional fields", async () => {
			givenStored();

			await service.create(PERIOD, {
				...input,
				shareType: "fixed",
				shareValue: 300000,
				notes: "Con boleta",
				sortOrder: 4,
				paid: false
			});

			expect(savedTransaction()).toMatchObject({
				shareType: "fixed",
				shareValue: 300000,
				notes: "Con boleta",
				sortOrder: 4,
				paid: false,
				paidAt: null
			});
		});

		it("sets the payment date when created as paid", async () => {
			givenStored();
			useClockAt(NOW);

			await service.create(PERIOD, { ...input, paid: true });

			expect(savedTransaction()).toMatchObject({
				paid: true,
				paidAt: NOW
			});
		});

		it("lets the sections service answer when the section is not in that month", async () => {
			const notFound = givenSectionMissing();

			await expect(service.create(PERIOD, input)).rejects.toBe(notFound);
			expect(sectionsService.findOne).toHaveBeenCalledWith(
				PERIOD_ID,
				SECTION_ID
			);
			expect(manager.save).not.toHaveBeenCalled();
		});

		it.each([
			[{ shareType: "percent" }],
			[{ shareType: "fixed", shareValue: null }],
			[{ shareValue: 50 }],
			[{ shareType: null, shareValue: 50 }],
			[{ shareType: "percent", shareValue: 101 }]
		] as const)(
			"throws InvalidShareError for %p before opening a transaction",
			async share => {
				await expect(
					service.create(PERIOD, { ...input, ...share })
				).rejects.toBeInstanceOf(InvalidShareError);
				expect(manager.transaction).not.toHaveBeenCalled();
			}
		);

		it("accepts a fixed share above 100 and a null share", async () => {
			givenStored();

			await service.create(PERIOD, {
				...input,
				shareType: "fixed",
				shareValue: 250000
			});
			await service.create(PERIOD, {
				...input,
				shareType: null,
				shareValue: null
			});

			expect(manager.save).toHaveBeenCalledTimes(2);
		});
	});

	describe("update", () => {
		it("locks the row, applies the change and rereads it in one transaction", async () => {
			const locked = givenLocked();
			const stored = givenStored({ description: "Arriendo depto" });

			await expect(
				service.update(PERIOD, TRANSACTION_ID, {
					description: "Arriendo depto"
				})
			).resolves.toEqual(
				Object.assign({}, stored, {
					myShare: 475000,
					installment: null,
					splitContactId: null,
					debtor: null,
					propagation: null
				})
			);
			expect(manager.transaction).toHaveBeenCalledTimes(1);
			expect(manager.lockBuilder.setLock).toHaveBeenCalledWith(
				"pessimistic_write",
				undefined,
				["transaction"]
			);
			expect(manager.save).toHaveBeenCalledWith(locked);
			expect(locked.description).toBe("Arriendo depto");
		});

		it("throws TransactionNotFoundError without saving", async () => {
			manager.createQueryBuilder.mockReturnValueOnce(manager.lockBuilder);

			await expect(
				service.update(PERIOD, TRANSACTION_ID, { description: "x" })
			).rejects.toBeInstanceOf(TransactionNotFoundError);
			expect(manager.save).not.toHaveBeenCalled();
		});

		it.each([
			[{ shareType: "percent", shareValue: 50 }, { shareType: null }],
			[{ shareType: "percent", shareValue: 50 }, { shareValue: null }],
			[
				{ shareType: "fixed", shareValue: 250000 },
				{ shareType: "percent" }
			],
			[{}, { shareType: "fixed" }],
			[{}, { shareValue: 10 }]
		] as const)(
			"validates the share of %p after applying %p",
			async (current, change) => {
				givenLocked(current);

				await expect(
					service.update(PERIOD, TRANSACTION_ID, change)
				).rejects.toBeInstanceOf(InvalidShareError);
				expect(manager.save).not.toHaveBeenCalled();
			}
		);

		it.each([
			[
				{ shareType: "percent", shareValue: 50 },
				{ shareType: null, shareValue: null }
			],
			[{ shareType: "percent", shareValue: 50 }, { shareValue: 100 }],
			[{}, { shareType: "fixed", shareValue: 250000 }]
		] as const)(
			"accepts the share of %p after applying %p",
			async (current, change) => {
				givenLocked(current);
				givenStored();

				await service.update(PERIOD, TRANSACTION_ID, change);

				expect(savedTransaction()).toMatchObject(change);
			}
		);

		it("changes the amount of a row without items", async () => {
			givenLocked();
			givenStored();

			await service.update(PERIOD, TRANSACTION_ID, { amount: -5000 });

			expect(manager.exists).toHaveBeenCalledWith(TransactionItem, {
				where: { transactionId: TRANSACTION_ID }
			});
			expect(savedTransaction().amount).toBe(-5000);
		});

		it("throws TransactionAmountFromItemsError for a different amount on a row with items", async () => {
			givenLocked();
			manager.exists.mockResolvedValue(true);

			await expect(
				service.update(PERIOD, TRANSACTION_ID, { amount: 1 })
			).rejects.toBeInstanceOf(TransactionAmountFromItemsError);
			expect(manager.save).not.toHaveBeenCalled();
		});

		it("does nothing with the same amount on a row with items", async () => {
			givenLocked();
			givenStored();
			manager.exists.mockResolvedValue(true);

			await service.update(PERIOD, TRANSACTION_ID, {
				amount: 950000,
				description: "Arriendo depto"
			});

			expect(manager.exists).not.toHaveBeenCalled();
			expect(savedTransaction()).toMatchObject({
				amount: 950000,
				description: "Arriendo depto"
			});
		});

		it("locks the new section for share when moving the row", async () => {
			givenLocked();
			givenStored({ sectionId: OTHER_SECTION_ID });

			await service.update(PERIOD, TRANSACTION_ID, {
				sectionId: OTHER_SECTION_ID
			});

			expect(manager.findOne).toHaveBeenCalledWith("Section", {
				where: { id: OTHER_SECTION_ID, periodId: PERIOD_ID },
				lock: { mode: "pessimistic_read" }
			});
			expect(savedTransaction().sectionId).toBe(OTHER_SECTION_ID);
		});

		it("does not look the section up when it stays the same", async () => {
			givenLocked();
			givenStored();

			await service.update(PERIOD, TRANSACTION_ID, {
				sectionId: SECTION_ID
			});

			expect(manager.findOne).not.toHaveBeenCalledWith(
				"Section",
				expect.anything()
			);
		});

		it("locks the month for share before the row when the body brings a section", async () => {
			givenLocked();
			givenStored({ sectionId: OTHER_SECTION_ID });

			await service.update(PERIOD, TRANSACTION_ID, {
				sectionId: OTHER_SECTION_ID
			});

			expect(manager.findOne).toHaveBeenNthCalledWith(1, "Period", {
				where: { id: PERIOD_ID },
				lock: { mode: "pessimistic_read" }
			});
			expect(manager.findOne.mock.invocationCallOrder[0]).toBeLessThan(
				manager.lockBuilder.getOne.mock.invocationCallOrder[0]
			);
		});

		it("does not lock the month when the body brings no section", async () => {
			givenLocked();
			givenStored();

			await service.update(PERIOD, TRANSACTION_ID, {
				description: "Arriendo depto"
			});

			expect(manager.findOne).not.toHaveBeenCalled();
		});

		it("lets the sections service answer when the new section is not in that month", async () => {
			givenLocked();
			const notFound = givenSectionMissing();

			await expect(
				service.update(PERIOD, TRANSACTION_ID, {
					sectionId: OTHER_SECTION_ID
				})
			).rejects.toBe(notFound);
			expect(manager.save).not.toHaveBeenCalled();
		});

		it("sets the payment date when the row becomes paid", async () => {
			givenLocked();
			givenStored();
			useClockAt(NOW);

			await service.update(PERIOD, TRANSACTION_ID, { paid: true });

			expect(savedTransaction()).toMatchObject({
				paid: true,
				paidAt: NOW
			});
		});

		it("clears the payment date when the row stops being paid", async () => {
			givenLocked({ paid: true, paidAt: PAID_AT });
			givenStored();

			await service.update(PERIOD, TRANSACTION_ID, { paid: false });

			expect(savedTransaction()).toMatchObject({
				paid: false,
				paidAt: null
			});
		});

		it.each([[{ paid: true }], [{ description: "Arriendo depto" }]])(
			"keeps the payment date with %p",
			async change => {
				givenLocked({ paid: true, paidAt: PAID_AT });
				givenStored();
				useClockAt(NOW);

				await service.update(PERIOD, TRANSACTION_ID, change);

				expect(savedTransaction().paidAt).toBe(PAID_AT);
			}
		);

		it("keeps an unpaid row without payment date", async () => {
			givenLocked();
			givenStored();

			await service.update(PERIOD, TRANSACTION_ID, { paid: false });

			expect(savedTransaction().paidAt).toBeNull();
		});

		it("clears the notes with null", async () => {
			givenLocked({ notes: "Con boleta" });
			givenStored();

			await service.update(PERIOD, TRANSACTION_ID, { notes: null });

			expect(savedTransaction().notes).toBeNull();
		});
	});

	describe("remove", () => {
		it("locks the row of that month and removes it", async () => {
			const locked = givenLocked();

			await service.remove(PERIOD, TRANSACTION_ID);

			expect(manager.transaction).toHaveBeenCalledTimes(1);
			expect(manager.lockBuilder.andWhere).toHaveBeenCalledWith(
				"section.periodId = :periodId",
				{ periodId: PERIOD_ID }
			);
			expect(manager.remove).toHaveBeenCalledWith(locked);
		});

		it("throws TransactionNotFoundError without removing", async () => {
			manager.createQueryBuilder.mockReturnValueOnce(manager.lockBuilder);

			await expect(
				service.remove(PERIOD, TRANSACTION_ID)
			).rejects.toBeInstanceOf(TransactionNotFoundError);
			expect(manager.remove).not.toHaveBeenCalled();
		});
	});
	describe("carryIntoPeriod", () => {
		it("lets the series service carry the series into the month with the given manager", async () => {
			await service.carryIntoPeriod(OCTOBER, manager as never);

			expect(seriesService.carryIntoPeriod).toHaveBeenCalledWith(
				manager,
				OCTOBER
			);
		});
	});

	describe("create in a series", () => {
		const input = {
			sectionId: SECTION_ID,
			description: "Arriendo",
			amount: 950000
		};

		it("locks the user for update before the section and starts a recurring series for the row", async () => {
			givenStored();

			const result = await service.create(PERIOD, {
				...input,
				recurring: true
			});

			expect(manager.findOne).toHaveBeenNthCalledWith(1, "User", {
				where: { id: PERIOD.userId },
				lock: { mode: "pessimistic_write" }
			});
			expect(manager.findOne).toHaveBeenNthCalledWith(
				2,
				"Section",
				expect.anything()
			);
			expect(seriesService.create).toHaveBeenCalledWith(
				manager,
				PERIOD.userId,
				"recurring",
				null
			);
			expect(savedTransaction()).toMatchObject({
				seriesId: NEW_SERIES.id,
				installmentNumber: null
			});
			expect(seriesService.endIfCompleted).toHaveBeenCalledWith(
				manager,
				NEW_SERIES,
				null
			);
			expect(seriesService.lockMonthsFrom).not.toHaveBeenCalled();
			expect(seriesService.copyIntoMonths).not.toHaveBeenCalled();
			expect(result.propagation).toBeNull();
		});

		it("starts an installment series with its total and the number of the row", async () => {
			givenStored();

			await service.create(PERIOD, {
				...input,
				installment: { number: 7, total: 12 }
			});

			expect(seriesService.create).toHaveBeenCalledWith(
				manager,
				PERIOD.userId,
				"installment",
				12
			);
			expect(savedTransaction().installmentNumber).toBe(7);
			expect(seriesService.endIfCompleted).toHaveBeenCalledWith(
				manager,
				NEW_SERIES,
				7
			);
		});

		it("locks the following months before the section and copies the row into them", async () => {
			givenStored();

			const result = await service.create(
				PERIOD,
				{ ...input, recurring: true },
				"following"
			);

			expect(seriesService.lockMonthsFrom).toHaveBeenCalledWith(
				manager,
				PERIOD
			);
			expect(
				seriesService.lockMonthsFrom.mock.invocationCallOrder[0]
			).toBeLessThan(manager.findOne.mock.invocationCallOrder[1]);
			expect(seriesService.copyIntoMonths).toHaveBeenCalledWith(
				manager,
				savedTransaction(),
				NEW_SERIES,
				PERIOD,
				[OCTOBER],
				"hogar"
			);
			expect(result.propagation).toBe(PROPAGATION);
		});

		describe("recurring by default of the section", () => {
			function givenSectionRecurringByDefault(
				recurringByDefault: boolean
			) {
				manager.findOne.mockResolvedValueOnce({
					...SECTION,
					recurringByDefault
				});
			}

			it("reads the section without locking it before the transaction and starts a recurring series when recurring does not come", async () => {
				givenSectionRecurringByDefault(true);
				givenStored();

				await service.create(PERIOD, input);

				expect(manager.findOne).toHaveBeenNthCalledWith(1, "Section", {
					where: { id: SECTION_ID, periodId: PERIOD_ID }
				});
				expect(
					manager.findOne.mock.invocationCallOrder[0]
				).toBeLessThan(manager.transaction.mock.invocationCallOrder[0]);
				expect(manager.findOne).toHaveBeenNthCalledWith(2, "User", {
					where: { id: PERIOD.userId },
					lock: { mode: "pessimistic_write" }
				});
				expect(seriesService.create).toHaveBeenCalledWith(
					manager,
					PERIOD.userId,
					"recurring",
					null
				);
				expect(savedTransaction().seriesId).toBe(NEW_SERIES.id);
			});

			it("copies the recurring row into the following months with scope=following", async () => {
				givenSectionRecurringByDefault(true);
				givenStored();

				const result = await service.create(PERIOD, input, "following");

				expect(seriesService.lockMonthsFrom).toHaveBeenCalledWith(
					manager,
					PERIOD
				);
				expect(seriesService.copyIntoMonths).toHaveBeenCalled();
				expect(result.propagation).toBe(PROPAGATION);
			});

			it("starts no series with recurring: false and does not read the default", async () => {
				givenSectionRecurringByDefault(true);
				givenStored();

				await service.create(PERIOD, { ...input, recurring: false });

				expect(seriesService.create).not.toHaveBeenCalled();
				expect(manager.findOne).not.toHaveBeenCalledWith(
					"User",
					expect.anything()
				);
				expect(manager.findOne).not.toHaveBeenCalledWith("Section", {
					where: { id: SECTION_ID, periodId: PERIOD_ID }
				});
				expect(savedTransaction().seriesId).toBeNull();
			});

			it("lets an installment win over the default of the section", async () => {
				givenSectionRecurringByDefault(true);
				givenStored();

				await service.create(PERIOD, {
					...input,
					installment: { number: 2, total: 6 }
				});

				expect(seriesService.create).toHaveBeenCalledTimes(1);
				expect(seriesService.create).toHaveBeenCalledWith(
					manager,
					PERIOD.userId,
					"installment",
					6
				);
			});

			it("starts no series in a section that is not recurring by default", async () => {
				givenSectionRecurringByDefault(false);
				givenStored();

				const result = await service.create(PERIOD, input, "following");

				expect(seriesService.create).not.toHaveBeenCalled();
				expect(seriesService.lockMonthsFrom).not.toHaveBeenCalled();
				expect(manager.findOne).not.toHaveBeenCalledWith(
					"User",
					expect.anything()
				);
				expect(savedTransaction().seriesId).toBeNull();
				expect(result.propagation).toBeNull();
			});
		});

		it("ignores the scope for a row without series and locks no user", async () => {
			givenStored();

			const result = await service.create(PERIOD, input, "following");

			expect(manager.findOne).not.toHaveBeenCalledWith(
				"User",
				expect.anything()
			);
			expect(seriesService.lockMonthsFrom).not.toHaveBeenCalled();
			expect(seriesService.create).not.toHaveBeenCalled();
			expect(result.propagation).toBeNull();
		});
	});

	describe("update in a series", () => {
		function givenSeenSeries(seriesId: string | null): QueryBuilderMock {
			const builder = createQueryBuilderMock();
			builder.getOne.mockResolvedValue(
				buildLockedTransaction({ seriesId })
			);
			manager.createQueryBuilder.mockReturnValueOnce(builder);

			return builder;
		}

		function givenLockedWithFollowing(
			current: Partial<Transaction> = {}
		): Transaction[] {
			const rows = [
				buildLockedTransaction({ seriesId: SERIES_ID, ...current }),
				buildLockedTransaction({
					id: FOLLOWING_ID,
					seriesId: SERIES_ID
				})
			];
			manager.lockBuilder.getMany.mockResolvedValue(rows);
			manager.createQueryBuilder.mockReturnValueOnce(manager.lockBuilder);

			return rows;
		}

		it("locks the series, the months and the rows in that order and applies the changes to the following rows", async () => {
			const seen = givenSeenSeries(SERIES_ID);
			seriesService.lock.mockResolvedValue(lockedSeries(buildSeries({})));
			const [, following] = givenLockedWithFollowing();
			givenStored();

			const result = await service.update(
				PERIOD,
				TRANSACTION_ID,
				{ description: "Luz" },
				"following"
			);

			expect(seriesService.lock).toHaveBeenCalledWith(manager, SERIES_ID);
			const order = [
				seen.getOne.mock.invocationCallOrder[0],
				seriesService.lock.mock.invocationCallOrder[0],
				seriesService.lockMonthsFrom.mock.invocationCallOrder[0],
				manager.lockBuilder.getMany.mock.invocationCallOrder[0],
				seriesService.applyToFollowing.mock.invocationCallOrder[0]
			];
			expect(order).toEqual(
				[...order].sort((first, second) => first - second)
			);
			expect(manager.lockBuilder.orderBy).toHaveBeenCalledWith(
				"transaction.id",
				"ASC"
			);
			expect(manager.lockBuilder.setLock).toHaveBeenCalledWith(
				"pessimistic_write",
				undefined,
				["transaction"]
			);
			expect(seriesService.applyToFollowing).toHaveBeenCalledWith(
				manager,
				[following],
				{ description: "Luz" },
				null
			);
			expect(manager.findOne).not.toHaveBeenCalledWith(
				"User",
				expect.anything()
			);
			expect(result.propagation).toBe(PROPAGATION);
		});

		it("applies the share of the row as a pair and the code of its new section", async () => {
			givenSeenSeries(SERIES_ID);
			seriesService.lock.mockResolvedValue(lockedSeries(buildSeries({})));
			givenLockedWithFollowing({ shareType: "percent", shareValue: 30 });
			givenStored();

			await service.update(
				PERIOD,
				TRANSACTION_ID,
				{ shareType: "fixed", sectionId: OTHER_SECTION_ID },
				"following"
			);

			expect(manager.findOneOrFail).toHaveBeenCalledWith("Section", {
				where: { id: OTHER_SECTION_ID }
			});
			expect(seriesService.applyToFollowing).toHaveBeenCalledWith(
				manager,
				[expect.objectContaining({ id: FOLLOWING_ID })],
				{ shareType: "fixed", shareValue: 30 },
				"hogar"
			);
		});

		it("answers empty lists without locking the following months when nothing propagates", async () => {
			givenSeenSeries(SERIES_ID);
			seriesService.lock.mockResolvedValue(lockedSeries(buildSeries({})));
			givenLocked({ seriesId: SERIES_ID });
			givenStored();

			const result = await service.update(
				PERIOD,
				TRANSACTION_ID,
				{ paid: true },
				"following"
			);

			expect(seriesService.lockMonthsFrom).not.toHaveBeenCalled();
			expect(seriesService.applyToFollowing).not.toHaveBeenCalled();
			expect(result.propagation).toEqual({ applied: [], skipped: [] });
		});

		it("locks the user, starts a recurring series for a row without series and copies it into the following months", async () => {
			givenSeenSeries(null);
			givenLocked({ seriesId: null });
			givenStored();

			const result = await service.update(
				PERIOD,
				TRANSACTION_ID,
				{ recurring: true },
				"following"
			);

			expect(manager.findOne).toHaveBeenCalledWith("User", {
				where: { id: PERIOD.userId },
				lock: { mode: "pessimistic_write" }
			});
			expect(seriesService.lock).not.toHaveBeenCalled();
			expect(seriesService.create).toHaveBeenCalledWith(
				manager,
				PERIOD.userId,
				"recurring",
				null
			);
			expect(savedTransaction().seriesId).toBe(NEW_SERIES.id);
			expect(seriesService.copyIntoMonths).toHaveBeenCalledWith(
				manager,
				savedTransaction(),
				NEW_SERIES,
				PERIOD,
				[OCTOBER],
				"hogar"
			);
			expect(result.propagation).toBe(PROPAGATION);
		});

		it("converts a row without series into an installment with its number", async () => {
			givenSeenSeries(null);
			givenLocked({ seriesId: null });
			givenStored();

			await service.update(PERIOD, TRANSACTION_ID, {
				installment: { number: 3, total: 6 }
			});

			expect(seriesService.create).toHaveBeenCalledWith(
				manager,
				PERIOD.userId,
				"installment",
				6
			);
			expect(savedTransaction().installmentNumber).toBe(3);
			expect(seriesService.endIfCompleted).toHaveBeenCalledWith(
				manager,
				NEW_SERIES,
				3
			);
			expect(seriesService.copyIntoMonths).not.toHaveBeenCalled();
		});

		it.each([
			["installment", InstallmentAlreadySetError],
			["recurring", TransactionAlreadyInSeriesError]
		] as const)(
			"rejects an installment on a row of a %s series before writing",
			async (kind, error) => {
				givenSeenSeries(SERIES_ID);
				seriesService.lock.mockResolvedValue(
					lockedSeries(buildSeries({ kind }))
				);

				await expect(
					service.update(PERIOD, TRANSACTION_ID, {
						installment: { number: 1, total: 3 }
					})
				).rejects.toBeInstanceOf(error);
				expect(manager.save).not.toHaveBeenCalled();
				expect(seriesService.create).not.toHaveBeenCalled();
			}
		);

		it("ends the series and removes its following rows with recurring: false", async () => {
			givenSeenSeries(SERIES_ID);
			const series = buildSeries({});
			seriesService.lock.mockResolvedValue(lockedSeries(series));
			const [, following] = givenLockedWithFollowing();
			givenStored();

			const result = await service.update(PERIOD, TRANSACTION_ID, {
				recurring: false
			});

			expect(seriesService.lockMonthsFrom).toHaveBeenCalledWith(
				manager,
				PERIOD
			);
			expect(seriesService.end).toHaveBeenCalledWith(manager, series);
			expect(seriesService.removeRows).toHaveBeenCalledWith(manager, [
				following
			]);
			expect(result.propagation).toBeNull();
		});

		it("starts over when the series of the row changed before locking it", async () => {
			givenSeenSeries(null);
			givenLocked({ seriesId: SERIES_ID });
			givenSeenSeries(SERIES_ID);
			seriesService.lock.mockResolvedValue(lockedSeries(buildSeries({})));

			await expect(
				service.update(PERIOD, TRANSACTION_ID, {
					installment: { number: 1, total: 3 }
				})
			).rejects.toBeInstanceOf(TransactionAlreadyInSeriesError);
			expect(manager.transaction).toHaveBeenCalledTimes(2);
		});

		it("gives up after three attempts if the series keeps changing", async () => {
			for (let attempt = 0; attempt < 3; attempt++) {
				givenSeenSeries(null);
				const locked = createQueryBuilderMock();
				locked.getOne.mockResolvedValue(
					buildLockedTransaction({ seriesId: SERIES_ID })
				);
				manager.createQueryBuilder.mockReturnValueOnce(locked);
			}

			await expect(
				service.update(PERIOD, TRANSACTION_ID, { recurring: true })
			).rejects.toBeInstanceOf(TransactionSeriesChangedError);
			expect(manager.transaction).toHaveBeenCalledTimes(3);
			expect(manager.save).not.toHaveBeenCalled();
		});
	});

	describe("remove in a series", () => {
		it("locks the series, the months and the rows and removes the row with the following ones, ending the series", async () => {
			const seen = createQueryBuilderMock();
			seen.getOne.mockResolvedValue(
				buildLockedTransaction({ seriesId: SERIES_ID })
			);
			manager.createQueryBuilder.mockReturnValueOnce(seen);
			const series = buildSeries({});
			seriesService.lock.mockResolvedValue(lockedSeries(series));
			const rows = [
				buildLockedTransaction({ seriesId: SERIES_ID }),
				buildLockedTransaction({
					id: FOLLOWING_ID,
					seriesId: SERIES_ID
				})
			];
			manager.lockBuilder.getMany.mockResolvedValue(rows);
			manager.createQueryBuilder.mockReturnValueOnce(manager.lockBuilder);

			await service.remove(PERIOD, TRANSACTION_ID, "following");

			expect(seriesService.lockMonthsFrom).toHaveBeenCalledWith(
				manager,
				PERIOD
			);
			expect(manager.remove).toHaveBeenCalledWith(rows);
			expect(seriesService.end).toHaveBeenCalledWith(manager, series);
		});

		it("removes only the row when it has no series", async () => {
			const seen = createQueryBuilderMock();
			seen.getOne.mockResolvedValue(
				buildLockedTransaction({ seriesId: null })
			);
			manager.createQueryBuilder.mockReturnValueOnce(seen);
			const locked = givenLocked({ seriesId: null });

			await service.remove(PERIOD, TRANSACTION_ID, "following");

			expect(seriesService.lock).not.toHaveBeenCalled();
			expect(seriesService.lockMonthsFrom).not.toHaveBeenCalled();
			expect(manager.remove).toHaveBeenCalledWith([locked]);
			expect(seriesService.end).not.toHaveBeenCalled();
		});

		it("answers TransactionNotFoundError for a row that is not in the month", async () => {
			manager.createQueryBuilder.mockReturnValueOnce(
				createQueryBuilderMock()
			);

			await expect(
				service.remove(PERIOD, TRANSACTION_ID, "following")
			).rejects.toBeInstanceOf(TransactionNotFoundError);
			expect(manager.remove).not.toHaveBeenCalled();
		});
	});

	describe("contacts of a row", () => {
		it("locks the user for key share before the row and then the new contact", async () => {
			const locked = givenLocked();
			givenStored();

			await service.update(PERIOD, TRANSACTION_ID, {
				contactId: CONTACT_ID
			});

			expect(manager.findOne).toHaveBeenNthCalledWith(1, "User", {
				where: { id: PERIOD.userId },
				lock: { mode: "for_key_share" }
			});
			expect(manager.findOne.mock.invocationCallOrder[0]).toBeLessThan(
				manager.lockBuilder.getOne.mock.invocationCallOrder[0]
			);
			expect(contactsService.lockAssignable).toHaveBeenCalledWith(
				manager,
				PERIOD.userId,
				CONTACT_ID
			);
			expect(locked.contactId).toBe(CONTACT_ID);
		});

		it.each([CONTACT_ID, null])(
			"does not check the contact when it receives %p on a row that has it",
			async contactId => {
				givenLocked({ contactId: CONTACT_ID });
				givenStored();

				await service.update(PERIOD, TRANSACTION_ID, { contactId });

				expect(contactsService.lockAssignable).not.toHaveBeenCalled();
				expect(savedTransaction().contactId).toBe(contactId);
			}
		);

		it("saves nothing when the contact cannot be assigned", async () => {
			givenLocked();
			contactsService.lockAssignable.mockRejectedValue(
				new ContactNotFoundError(CONTACT_ID)
			);

			await expect(
				service.update(PERIOD, TRANSACTION_ID, {
					contactId: CONTACT_ID
				})
			).rejects.toBeInstanceOf(ContactNotFoundError);
			expect(manager.save).not.toHaveBeenCalled();
		});

		it("replaces the split only when its contact changes", async () => {
			givenLocked();
			givenStored();
			await service.update(PERIOD, TRANSACTION_ID, {
				splitContactId: CONTACT_ID
			});
			splitsService.findAll.mockResolvedValue([
				{ transactionId: TRANSACTION_ID, contactId: CONTACT_ID }
			]);
			givenLocked();
			await service.update(PERIOD, TRANSACTION_ID, {
				splitContactId: CONTACT_ID
			});

			expect(splitsService.replace.mock.calls).toEqual([
				[manager, [TRANSACTION_ID], CONTACT_ID]
			]);
			expect(contactsService.lockAssignable).toHaveBeenCalledTimes(1);
		});
	});

	describe("debtor of an installment", () => {
		const input = {
			sectionId: SECTION_ID,
			description: "Ripley",
			amount: 510_000
		};

		it("assigns the debtor of a new installment and merges the months of both series", async () => {
			givenStored();

			const result = await service.create(
				PERIOD,
				{
					...input,
					installment: { number: 3, total: 8 },
					debtor: DEBTOR
				},
				"following"
			);

			expect(debtorsService.assign).toHaveBeenCalledWith(
				manager,
				{
					transaction: savedTransaction(),
					series: NEW_SERIES,
					debtorSeries: null,
					period: PERIOD,
					followingMonths: [OCTOBER]
				},
				DEBTOR,
				"following"
			);
			expect(result.propagation).toEqual({
				applied: [
					{ year: 2026, month: 10 },
					{ year: 2026, month: 11 }
				],
				skipped: []
			});
		});

		it.each([{}, { recurring: true }])(
			"rejects a debtor on a new row with %p before opening a transaction",
			async flags => {
				await expect(
					service.create(PERIOD, {
						...input,
						...flags,
						debtor: DEBTOR
					})
				).rejects.toBeInstanceOf(InvalidDebtorError);
				expect(manager.transaction).not.toHaveBeenCalled();
			}
		);

		describe("of a row that already has one", () => {
			const series = buildSeries({
				kind: "installment",
				installmentTotal: 8
			});
			const debtorSeries = buildSeries({ id: OTHER_SECTION_ID });

			function givenInstallment(): Transaction {
				const seen = createQueryBuilderMock();
				seen.getOne.mockResolvedValue(
					buildLockedTransaction({ seriesId: SERIES_ID })
				);
				manager.createQueryBuilder.mockReturnValueOnce(seen);
				seriesService.lock.mockResolvedValue({ series, debtorSeries });
				const current = buildLockedTransaction({ seriesId: SERIES_ID });
				manager.lockBuilder.getMany.mockResolvedValue([current]);
				manager.lockBuilder.getOne.mockResolvedValue(current);
				manager.createQueryBuilder.mockReturnValueOnce(
					manager.lockBuilder
				);
				givenStored();

				return current;
			}

			it.each([
				["assign", DEBTOR, [DEBTOR, "this"]],
				["remove", null, ["this"]]
			] as const)(
				"calls %s for the debtor %p with both series",
				async (method, debtor, args) => {
					const current = givenInstallment();

					await service.update(PERIOD, TRANSACTION_ID, { debtor });

					expect(debtorsService[method]).toHaveBeenCalledWith(
						manager,
						{
							transaction: current,
							series,
							debtorSeries,
							period: PERIOD,
							followingMonths: []
						},
						...args
					);
				}
			);

			it("cuts the debtor series with recurring: false", async () => {
				givenInstallment();

				await service.update(PERIOD, TRANSACTION_ID, {
					recurring: false
				});

				expect(debtorsService.cutFollowing).toHaveBeenCalledWith(
					manager,
					PERIOD,
					debtorSeries
				);
			});

			it("removes the debtor rows when the row and the following ones are deleted", async () => {
				givenInstallment();

				await service.remove(PERIOD, TRANSACTION_ID, "following");

				expect(debtorsService.cutFrom).toHaveBeenCalledWith(
					manager,
					PERIOD,
					debtorSeries
				);
			});

			it("leaves the debtor series alone when only the row is deleted", async () => {
				givenLocked({ seriesId: SERIES_ID });

				await service.remove(PERIOD, TRANSACTION_ID);

				expect(debtorsService.cutFrom).not.toHaveBeenCalled();
			});
		});

		it("reads the debtor of each installment from its row in the month", async () => {
			const debtorRows = createQueryBuilderMock();
			debtorRows.getMany.mockResolvedValue([
				buildTransaction({
					seriesId: FOLLOWING_ID,
					sectionId: OTHER_SECTION_ID,
					amount: 210_000,
					contactId: CONTACT_ID
				})
			]);
			manager.readBuilder.getMany.mockResolvedValue([
				buildTransaction({
					series: buildSeries({ debtorSeriesId: FOLLOWING_ID })
				})
			]);
			manager.createQueryBuilder
				.mockReturnValueOnce(manager.readBuilder)
				.mockReturnValueOnce(debtorRows);

			const [row] = await service.findAllByPeriod(PERIOD_ID);

			expect(row.debtor).toEqual(DEBTOR);
			expect(debtorRows.andWhere).toHaveBeenCalledWith(
				"transaction.seriesId IN (:...seriesIds)",
				{ seriesIds: [FOLLOWING_ID] }
			);
		});

		it("rejects a debtor on a row of a recurring series without saving", async () => {
			const seen = createQueryBuilderMock();
			seen.getOne.mockResolvedValue(
				buildLockedTransaction({ seriesId: SERIES_ID })
			);
			manager.createQueryBuilder.mockReturnValueOnce(seen);
			seriesService.lock.mockResolvedValue(lockedSeries(buildSeries({})));

			await expect(
				service.update(PERIOD, TRANSACTION_ID, { debtor: DEBTOR })
			).rejects.toBeInstanceOf(InvalidDebtorError);
			expect(manager.save).not.toHaveBeenCalled();
		});
	});
});
