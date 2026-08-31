import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";

import { Transaction } from "../../src/transactions/entities/transaction.entity";
import { TransactionItem } from "../../src/transactions/entities/transaction-item.entity";
import type { ItemsTotal } from "../../src/transactions/interfaces/items-total.interface";
import { TransactionItemsService } from "../../src/transactions/transaction-items.service";
import {
	InvalidShareError,
	TransactionAmountOutOfRangeError,
	TransactionItemNotFoundError,
	TransactionNotFoundError,
	TransactionShareOutOfRangeError
} from "../../src/transactions/transactions.errors";
import { TransactionsService } from "../../src/transactions/transactions.service";

const PERIOD_ID = "7a1d5c2e-0b3f-4e8a-9c64-1f2d3e4a5b6c";
const TRANSACTION_ID = "5d0c8f3e-7a21-4b6e-9f43-2c1d0e9b8a76";
const ITEM_ID = "1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b";
const TIMESTAMP = new Date("2026-09-01T12:00:00.000Z");
const MAX = Number.MAX_SAFE_INTEGER;
const ROW_WITH_SHARE = { id: TRANSACTION_ID, myShare: 22995, items: [] };

function buildItem(overrides: Partial<TransactionItem> = {}): TransactionItem {
	return Object.assign(new TransactionItem(), {
		id: ITEM_ID,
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

interface SumBuilderMock {
	select: jest.Mock<SumBuilderMock>;
	where: jest.Mock<SumBuilderMock>;
	getRawOne: jest.Mock<Promise<ItemsTotal | undefined>>;
}

function createSumBuilderMock(): SumBuilderMock {
	const builder: SumBuilderMock = {
		select: jest.fn(() => builder),
		where: jest.fn(() => builder),
		getRawOne: jest.fn(() => Promise.resolve({ total: "45990" }))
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
	const sumBuilder = createSumBuilderMock();
	const manager = {
		sumBuilder,
		transaction: jest.fn(),
		createQueryBuilder: jest.fn(() => sumBuilder),
		findOne: jest.fn(() =>
			Promise.resolve<TransactionItem | null>(buildItem())
		),
		create: jest.fn((entity: new () => object, data: object) =>
			Object.assign(new entity(), data)
		),
		merge: jest.fn((_entity: unknown, target: object, source: object) =>
			assignDefined(target, source)
		),
		save: jest.fn((entity: object) => Promise.resolve(entity)),
		remove: jest.fn(() => Promise.resolve()),
		update: jest.fn(() => Promise.resolve()),
		find: jest.fn(() => Promise.resolve<TransactionItem[]>([]))
	};
	manager.transaction.mockImplementation(
		(work: (transactionManager: typeof manager) => Promise<unknown>) =>
			work(manager)
	);

	return manager;
}

describe("TransactionItemsService", () => {
	let service: TransactionItemsService;
	let manager: ReturnType<typeof createManagerMock>;
	let transactionsService: { lockForUpdate: jest.Mock; findOne: jest.Mock };

	beforeEach(async () => {
		manager = createManagerMock();
		transactionsService = {
			lockForUpdate: jest
				.fn()
				.mockResolvedValue(
					Object.assign(new Transaction(), { id: TRANSACTION_ID })
				),
			findOne: jest.fn().mockResolvedValue(ROW_WITH_SHARE)
		};

		const moduleRef = await Test.createTestingModule({
			providers: [
				TransactionItemsService,
				{
					provide: getRepositoryToken(TransactionItem),
					useValue: { manager }
				},
				{ provide: TransactionsService, useValue: transactionsService }
			]
		}).compile();

		service = moduleRef.get(TransactionItemsService);
	});

	function givenTotal(total: string | null): void {
		manager.sumBuilder.getRawOne.mockResolvedValue({ total });
	}

	function givenStoredItems(
		...items: Pick<TransactionItem, "amount" | "shareType" | "shareValue">[]
	): void {
		manager.find.mockResolvedValue(items.map(item => buildItem(item)));
	}

	function savedItem(): TransactionItem {
		const [[saved]] = manager.save.mock.calls as unknown as [
			[TransactionItem]
		];

		return saved;
	}

	function expectRowLockedFirst(): void {
		expect(transactionsService.lockForUpdate).toHaveBeenCalledWith(
			manager,
			PERIOD_ID,
			TRANSACTION_ID
		);
		expect(
			transactionsService.lockForUpdate.mock.invocationCallOrder[0]
		).toBeLessThan(manager.createQueryBuilder.mock.invocationCallOrder[0]);
	}

	function expectSumOfItems(): void {
		expect(manager.createQueryBuilder).toHaveBeenCalledWith(
			TransactionItem,
			"item"
		);
		expect(manager.sumBuilder.select).toHaveBeenCalledWith(
			"SUM(item.amount)",
			"total"
		);
		expect(manager.sumBuilder.where).toHaveBeenCalledWith(
			"item.transactionId = :transactionId",
			{ transactionId: TRANSACTION_ID }
		);
	}

	describe("create", () => {
		const input = {
			description: "Supermercado",
			amount: 45990,
			date: "2026-09-03"
		};

		it("locks the row, inserts the item and stores the sum in one transaction", async () => {
			await expect(
				service.create(PERIOD_ID, TRANSACTION_ID, input)
			).resolves.toBe(ROW_WITH_SHARE);

			expect(manager.transaction).toHaveBeenCalledTimes(1);
			expectRowLockedFirst();
			expect(manager.create).toHaveBeenCalledWith(TransactionItem, {
				...input,
				shareType: null,
				shareValue: null,
				transactionId: TRANSACTION_ID
			});
			expect(savedItem()).toBeInstanceOf(TransactionItem);
			expect(manager.save.mock.invocationCallOrder[0]).toBeLessThan(
				manager.sumBuilder.getRawOne.mock.invocationCallOrder[0]
			);
			expectSumOfItems();
			expect(manager.update).toHaveBeenCalledWith(
				Transaction,
				{ id: TRANSACTION_ID },
				{ amount: 45990 }
			);
		});

		it("answers the whole row reread with the same manager", async () => {
			await service.create(PERIOD_ID, TRANSACTION_ID, input);

			expect(transactionsService.findOne).toHaveBeenCalledWith(
				PERIOD_ID,
				TRANSACTION_ID,
				manager
			);
			expect(manager.update.mock.invocationCallOrder[0]).toBeLessThan(
				transactionsService.findOne.mock.invocationCallOrder[0]
			);
		});

		it("keeps the share of the item", async () => {
			await service.create(PERIOD_ID, TRANSACTION_ID, {
				...input,
				shareType: "percent",
				shareValue: 50
			});

			expect(savedItem()).toMatchObject({
				shareType: "percent",
				shareValue: 50
			});
		});

		it.each([
			[{ shareType: "percent" }],
			[{ shareValue: 50 }],
			[{ shareType: null, shareValue: 0 }],
			[{ shareType: "fixed", shareValue: null }],
			[{ shareType: "percent", shareValue: 101 }]
		] as const)(
			"throws InvalidShareError for %p before opening a transaction",
			async share => {
				await expect(
					service.create(PERIOD_ID, TRANSACTION_ID, {
						...input,
						...share
					})
				).rejects.toBeInstanceOf(InvalidShareError);
				expect(manager.transaction).not.toHaveBeenCalled();
			}
		);

		it("inserts nothing when the row is not in that month", async () => {
			const notFound = new TransactionNotFoundError(TRANSACTION_ID);
			transactionsService.lockForUpdate.mockRejectedValue(notFound);

			await expect(
				service.create(PERIOD_ID, TRANSACTION_ID, input)
			).rejects.toBe(notFound);
			expect(manager.save).not.toHaveBeenCalled();
			expect(manager.update).not.toHaveBeenCalled();
		});

		it.each([
			["9007199254740991", MAX],
			["-9007199254740991", -MAX],
			["0", 0],
			["-150000", -150000]
		])("stores a sum of %p as %p", async (total, amount) => {
			givenTotal(total);

			await service.create(PERIOD_ID, TRANSACTION_ID, input);

			expect(manager.update).toHaveBeenCalledWith(
				Transaction,
				{ id: TRANSACTION_ID },
				{ amount }
			);
		});

		it.each([
			"9007199254740992",
			"-9007199254740992",
			"18014398509481982",
			"123456789012345678901234567890"
		])(
			"throws TransactionAmountOutOfRangeError for a sum of %p without storing it",
			async total => {
				givenTotal(total);

				await expect(
					service.create(PERIOD_ID, TRANSACTION_ID, input)
				).rejects.toBeInstanceOf(TransactionAmountOutOfRangeError);
				expect(manager.update).not.toHaveBeenCalled();
				expect(transactionsService.findOne).not.toHaveBeenCalled();
			}
		);
	});

	describe("the sum of the shares of the items", () => {
		const fullMax = { amount: MAX, shareType: null, shareValue: null };
		const negativeMaxWithoutShare = {
			amount: -MAX,
			shareType: "fixed" as const,
			shareValue: 0
		};
		const input = {
			description: "Supermercado",
			amount: 2,
			date: "2026-09-03"
		};

		it("reads the amount and the share of every item of that row", async () => {
			givenTotal("0");

			await service.create(PERIOD_ID, TRANSACTION_ID, input);

			expect(manager.find).toHaveBeenCalledWith(TransactionItem, {
				where: { transactionId: TRANSACTION_ID },
				select: { amount: true, shareType: true, shareValue: true }
			});
		});

		it("stores the sum when the shares add up to exactly the maximum", async () => {
			givenTotal("0");
			givenStoredItems(fullMax, negativeMaxWithoutShare);

			await service.create(PERIOD_ID, TRANSACTION_ID, input);

			expect(manager.update).toHaveBeenCalledWith(
				Transaction,
				{ id: TRANSACTION_ID },
				{ amount: 0 }
			);
		});

		it("throws TransactionShareOutOfRangeError on create without storing the sum", async () => {
			givenTotal("2");
			givenStoredItems(fullMax, negativeMaxWithoutShare, {
				amount: 2,
				shareType: null,
				shareValue: null
			});

			await expect(
				service.create(PERIOD_ID, TRANSACTION_ID, input)
			).rejects.toBeInstanceOf(TransactionShareOutOfRangeError);
			expect(manager.update).not.toHaveBeenCalled();
			expect(transactionsService.findOne).not.toHaveBeenCalled();
		});

		it("throws TransactionShareOutOfRangeError below the minimum on update", async () => {
			givenTotal("-2");
			givenStoredItems(
				{ amount: -MAX, shareType: null, shareValue: null },
				{ amount: MAX, shareType: "fixed", shareValue: 0 },
				{ amount: -2, shareType: null, shareValue: null }
			);

			await expect(
				service.update(PERIOD_ID, TRANSACTION_ID, ITEM_ID, {
					amount: -2
				})
			).rejects.toBeInstanceOf(TransactionShareOutOfRangeError);
			expect(manager.update).not.toHaveBeenCalled();
		});

		it("throws TransactionShareOutOfRangeError when removing an item raises the shares", async () => {
			givenTotal("1");
			givenStoredItems(fullMax, negativeMaxWithoutShare, {
				amount: 1,
				shareType: null,
				shareValue: null
			});

			await expect(
				service.remove(PERIOD_ID, TRANSACTION_ID, ITEM_ID)
			).rejects.toBeInstanceOf(TransactionShareOutOfRangeError);
			expect(manager.update).not.toHaveBeenCalled();
		});

		it("checks the amount before the shares", async () => {
			givenTotal("9007199254740992");

			await expect(
				service.create(PERIOD_ID, TRANSACTION_ID, input)
			).rejects.toBeInstanceOf(TransactionAmountOutOfRangeError);
			expect(manager.find).not.toHaveBeenCalled();
		});
	});

	describe("update", () => {
		it("changes the item of that row and stores the new sum", async () => {
			const item = buildItem();
			manager.findOne.mockResolvedValue(item);
			givenTotal("50000");

			await expect(
				service.update(PERIOD_ID, TRANSACTION_ID, ITEM_ID, {
					amount: 50000
				})
			).resolves.toBe(ROW_WITH_SHARE);

			expect(manager.transaction).toHaveBeenCalledTimes(1);
			expectRowLockedFirst();
			expect(manager.findOne).toHaveBeenCalledWith(TransactionItem, {
				where: { id: ITEM_ID, transactionId: TRANSACTION_ID }
			});
			expect(manager.save).toHaveBeenCalledWith(item);
			expect(item.amount).toBe(50000);
			expectSumOfItems();
			expect(manager.update).toHaveBeenCalledWith(
				Transaction,
				{ id: TRANSACTION_ID },
				{ amount: 50000 }
			);
			expect(transactionsService.findOne).toHaveBeenCalledWith(
				PERIOD_ID,
				TRANSACTION_ID,
				manager
			);
		});

		it("throws TransactionItemNotFoundError when the item is not of that row", async () => {
			manager.findOne.mockResolvedValue(null);

			await expect(
				service.update(PERIOD_ID, TRANSACTION_ID, ITEM_ID, {
					amount: 1
				})
			).rejects.toBeInstanceOf(TransactionItemNotFoundError);
			expect(manager.save).not.toHaveBeenCalled();
			expect(manager.update).not.toHaveBeenCalled();
		});

		it("propagates TransactionNotFoundError without reading the item", async () => {
			const notFound = new TransactionNotFoundError(TRANSACTION_ID);
			transactionsService.lockForUpdate.mockRejectedValue(notFound);

			await expect(
				service.update(PERIOD_ID, TRANSACTION_ID, ITEM_ID, {
					amount: 1
				})
			).rejects.toBe(notFound);
			expect(manager.findOne).not.toHaveBeenCalled();
		});

		it.each([
			[{ shareType: "percent", shareValue: 50 }, { shareType: null }],
			[{ shareType: "percent", shareValue: 50 }, { shareValue: null }],
			[
				{ shareType: "fixed", shareValue: 250000 },
				{ shareType: "percent" }
			],
			[{}, { shareValue: 10 }]
		] as const)(
			"validates the share of %p after applying %p",
			async (current, change) => {
				manager.findOne.mockResolvedValue(buildItem(current));

				await expect(
					service.update(PERIOD_ID, TRANSACTION_ID, ITEM_ID, change)
				).rejects.toBeInstanceOf(InvalidShareError);
				expect(manager.save).not.toHaveBeenCalled();
			}
		);

		it("removes the share of an item with both fields in null", async () => {
			manager.findOne.mockResolvedValue(
				buildItem({ shareType: "percent", shareValue: 50 })
			);

			await service.update(PERIOD_ID, TRANSACTION_ID, ITEM_ID, {
				shareType: null,
				shareValue: null
			});

			expect(savedItem()).toMatchObject({
				shareType: null,
				shareValue: null
			});
		});

		it("does not store a sum out of range", async () => {
			givenTotal("9007199254740992");

			await expect(
				service.update(PERIOD_ID, TRANSACTION_ID, ITEM_ID, {
					amount: MAX
				})
			).rejects.toBeInstanceOf(TransactionAmountOutOfRangeError);
			expect(manager.update).not.toHaveBeenCalled();
		});
	});

	describe("remove", () => {
		it("removes the item of that row and stores the new sum", async () => {
			const item = buildItem();
			manager.findOne.mockResolvedValue(item);
			givenTotal("-1000");

			await service.remove(PERIOD_ID, TRANSACTION_ID, ITEM_ID);

			expect(manager.transaction).toHaveBeenCalledTimes(1);
			expectRowLockedFirst();
			expect(manager.remove).toHaveBeenCalledWith(item);
			expect(manager.remove.mock.invocationCallOrder[0]).toBeLessThan(
				manager.sumBuilder.getRawOne.mock.invocationCallOrder[0]
			);
			expect(manager.update).toHaveBeenCalledWith(
				Transaction,
				{ id: TRANSACTION_ID },
				{ amount: -1000 }
			);
		});

		it("keeps the amount of the row when the last item is removed", async () => {
			givenTotal(null);

			await service.remove(PERIOD_ID, TRANSACTION_ID, ITEM_ID);

			expect(manager.remove).toHaveBeenCalledTimes(1);
			expect(manager.update).not.toHaveBeenCalled();
		});

		it("keeps the amount of the row when the sum comes back empty", async () => {
			manager.sumBuilder.getRawOne.mockResolvedValue(undefined);

			await service.remove(PERIOD_ID, TRANSACTION_ID, ITEM_ID);

			expect(manager.update).not.toHaveBeenCalled();
		});

		it("throws TransactionItemNotFoundError without removing", async () => {
			manager.findOne.mockResolvedValue(null);

			await expect(
				service.remove(PERIOD_ID, TRANSACTION_ID, ITEM_ID)
			).rejects.toBeInstanceOf(TransactionItemNotFoundError);
			expect(manager.remove).not.toHaveBeenCalled();
		});

		it("propagates TransactionNotFoundError without removing", async () => {
			const notFound = new TransactionNotFoundError(TRANSACTION_ID);
			transactionsService.lockForUpdate.mockRejectedValue(notFound);

			await expect(
				service.remove(PERIOD_ID, TRANSACTION_ID, ITEM_ID)
			).rejects.toBe(notFound);
			expect(manager.remove).not.toHaveBeenCalled();
		});
	});
});
