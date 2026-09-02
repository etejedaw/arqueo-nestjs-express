import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";

import { SectionsService } from "../../src/sections/sections.service";
import { Transaction } from "../../src/transactions/entities/transaction.entity";
import { TransactionItem } from "../../src/transactions/entities/transaction-item.entity";
import type { TransactionSection } from "../../src/transactions/interfaces/transaction-section.interface";
import {
	InvalidShareError,
	TransactionAmountFromItemsError,
	TransactionNotFoundError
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

const SECTION: TransactionSection = {
	id: SECTION_ID,
	periodId: PERIOD_ID,
	shareType: "percent",
	shareValue: 50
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
		exists: jest.fn(() => Promise.resolve(false)),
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

	beforeEach(async () => {
		manager = createManagerMock();
		sectionsService = { findOne: jest.fn() };

		const moduleRef = await Test.createTestingModule({
			providers: [
				TransactionsService,
				{
					provide: getRepositoryToken(Transaction),
					useValue: { manager }
				},
				{ provide: SectionsService, useValue: sectionsService }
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

			await expect(service.create(PERIOD_ID, input)).resolves.toEqual(
				Object.assign({}, stored, { myShare: 475000 })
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

			await service.create(PERIOD_ID, input);

			expect(manager.create).toHaveBeenCalledWith(Transaction, {
				...input,
				shareType: null,
				shareValue: null,
				notes: null,
				paidAt: null
			});
			expect(savedTransaction()).toBeInstanceOf(Transaction);
		});

		it("rereads the inserted row within the month in the same transaction", async () => {
			givenStored();

			await service.create(PERIOD_ID, input);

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

			await service.create(PERIOD_ID, {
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

			await service.create(PERIOD_ID, { ...input, paid: true });

			expect(savedTransaction()).toMatchObject({
				paid: true,
				paidAt: NOW
			});
		});

		it("lets the sections service answer when the section is not in that month", async () => {
			const notFound = givenSectionMissing();

			await expect(service.create(PERIOD_ID, input)).rejects.toBe(
				notFound
			);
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
					service.create(PERIOD_ID, { ...input, ...share })
				).rejects.toBeInstanceOf(InvalidShareError);
				expect(manager.transaction).not.toHaveBeenCalled();
			}
		);

		it("accepts a fixed share above 100 and a null share", async () => {
			givenStored();

			await service.create(PERIOD_ID, {
				...input,
				shareType: "fixed",
				shareValue: 250000
			});
			await service.create(PERIOD_ID, {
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
				service.update(PERIOD_ID, TRANSACTION_ID, {
					description: "Arriendo depto"
				})
			).resolves.toEqual(Object.assign({}, stored, { myShare: 475000 }));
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
				service.update(PERIOD_ID, TRANSACTION_ID, { description: "x" })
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
					service.update(PERIOD_ID, TRANSACTION_ID, change)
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

				await service.update(PERIOD_ID, TRANSACTION_ID, change);

				expect(savedTransaction()).toMatchObject(change);
			}
		);

		it("changes the amount of a row without items", async () => {
			givenLocked();
			givenStored();

			await service.update(PERIOD_ID, TRANSACTION_ID, { amount: -5000 });

			expect(manager.exists).toHaveBeenCalledWith(TransactionItem, {
				where: { transactionId: TRANSACTION_ID }
			});
			expect(savedTransaction().amount).toBe(-5000);
		});

		it("throws TransactionAmountFromItemsError for a different amount on a row with items", async () => {
			givenLocked();
			manager.exists.mockResolvedValue(true);

			await expect(
				service.update(PERIOD_ID, TRANSACTION_ID, { amount: 1 })
			).rejects.toBeInstanceOf(TransactionAmountFromItemsError);
			expect(manager.save).not.toHaveBeenCalled();
		});

		it("does nothing with the same amount on a row with items", async () => {
			givenLocked();
			givenStored();
			manager.exists.mockResolvedValue(true);

			await service.update(PERIOD_ID, TRANSACTION_ID, {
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

			await service.update(PERIOD_ID, TRANSACTION_ID, {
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

			await service.update(PERIOD_ID, TRANSACTION_ID, {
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

			await service.update(PERIOD_ID, TRANSACTION_ID, {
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

			await service.update(PERIOD_ID, TRANSACTION_ID, {
				description: "Arriendo depto"
			});

			expect(manager.findOne).not.toHaveBeenCalled();
		});

		it("lets the sections service answer when the new section is not in that month", async () => {
			givenLocked();
			const notFound = givenSectionMissing();

			await expect(
				service.update(PERIOD_ID, TRANSACTION_ID, {
					sectionId: OTHER_SECTION_ID
				})
			).rejects.toBe(notFound);
			expect(manager.save).not.toHaveBeenCalled();
		});

		it("sets the payment date when the row becomes paid", async () => {
			givenLocked();
			givenStored();
			useClockAt(NOW);

			await service.update(PERIOD_ID, TRANSACTION_ID, { paid: true });

			expect(savedTransaction()).toMatchObject({
				paid: true,
				paidAt: NOW
			});
		});

		it("clears the payment date when the row stops being paid", async () => {
			givenLocked({ paid: true, paidAt: PAID_AT });
			givenStored();

			await service.update(PERIOD_ID, TRANSACTION_ID, { paid: false });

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

				await service.update(PERIOD_ID, TRANSACTION_ID, change);

				expect(savedTransaction().paidAt).toBe(PAID_AT);
			}
		);

		it("keeps an unpaid row without payment date", async () => {
			givenLocked();
			givenStored();

			await service.update(PERIOD_ID, TRANSACTION_ID, { paid: false });

			expect(savedTransaction().paidAt).toBeNull();
		});

		it("clears the notes with null", async () => {
			givenLocked({ notes: "Con boleta" });
			givenStored();

			await service.update(PERIOD_ID, TRANSACTION_ID, { notes: null });

			expect(savedTransaction().notes).toBeNull();
		});
	});

	describe("remove", () => {
		it("locks the row of that month and removes it", async () => {
			const locked = givenLocked();

			await service.remove(PERIOD_ID, TRANSACTION_ID);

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
				service.remove(PERIOD_ID, TRANSACTION_ID)
			).rejects.toBeInstanceOf(TransactionNotFoundError);
			expect(manager.remove).not.toHaveBeenCalled();
		});
	});
});
