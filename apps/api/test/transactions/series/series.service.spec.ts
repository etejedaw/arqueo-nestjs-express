import { Test } from "@nestjs/testing";
import { In } from "typeorm";

import { Transaction } from "../../../src/transactions/entities/transaction.entity";
import { TransactionItem } from "../../../src/transactions/entities/transaction-item.entity";
import { TransactionSeries } from "../../../src/transactions/series/entities/transaction-series.entity";
import { SeriesDebtorChangedError } from "../../../src/transactions/series/series.errors";
import { SeriesService } from "../../../src/transactions/series/series.service";
import { SplitsService } from "../../../src/transactions/splits/splits.service";

const USER_ID = "3f1c2a9e-6b1d-4c3e-9a7f-2d5e8b0c4a11";
const SEPTEMBER = {
	id: "7a1d5c2e-0b3f-4e8a-9c64-1f2d3e4a5b6c",
	userId: USER_ID,
	year: 2026,
	month: 9
};
const OCTOBER = {
	...SEPTEMBER,
	id: "8b2e6d3f-1c4a-4f9b-8d75-2a3e4f5b6c7d",
	month: 10
};
const NOVEMBER = {
	...SEPTEMBER,
	id: "0a1b2c3d-4e5f-4061-8728-394a5b6c7d8e",
	month: 11
};
const JANUARY = {
	...SEPTEMBER,
	id: "1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b",
	year: 2027,
	month: 1
};
const RENT_ID = "11111111-1111-4111-8111-111111111111";
const PHONE_ID = "22222222-2222-4222-8222-222222222222";
const TRAVEL_ID = "33333333-3333-4333-8333-333333333333";
const SEPTEMBER_HOGAR = "c4d5e6f7-a8b9-4c0d-8e1f-2a3b4c5d6e7f";
const OCTOBER_HOGAR = "d5e6f7a8-b9c0-4d1e-8f2a-3b4c5d6e7f80";
const NOVEMBER_HOGAR = "e6f7a8b9-c0d1-4e2f-9a3b-4c5d6e7f8091";
const ENDED_AT = new Date("2026-08-31T23:00:00.000Z");
const NOW = new Date("2026-09-05T22:10:00.000Z");

function buildSeries(overrides: Partial<TransactionSeries>): TransactionSeries {
	return Object.assign(new TransactionSeries(), {
		id: RENT_ID,
		userId: USER_ID,
		kind: "recurring",
		installmentTotal: null,
		endedAt: null,
		...overrides
	});
}

function buildRow(overrides: Partial<Transaction>): Transaction {
	return Object.assign(new Transaction(), {
		id: "5d0c8f3e-7a21-4b6e-9f43-2c1d0e9b8a76",
		sectionId: SEPTEMBER_HOGAR,
		seriesId: RENT_ID,
		installmentNumber: null,
		description: "Arriendo",
		amount: 950_000,
		shareType: null,
		shareValue: null,
		sortOrder: 0,
		notes: null,
		paid: true,
		paidAt: ENDED_AT,
		contactId: null,
		...overrides
	});
}

interface QueryBuilderMock {
	select: jest.Mock<QueryBuilderMock>;
	addSelect: jest.Mock<QueryBuilderMock>;
	distinct: jest.Mock<QueryBuilderMock>;
	distinctOn: jest.Mock<QueryBuilderMock>;
	innerJoin: jest.Mock<QueryBuilderMock>;
	where: jest.Mock<QueryBuilderMock>;
	andWhere: jest.Mock<QueryBuilderMock>;
	orderBy: jest.Mock<QueryBuilderMock>;
	addOrderBy: jest.Mock<QueryBuilderMock>;
	setLock: jest.Mock<QueryBuilderMock>;
	limit: jest.Mock<QueryBuilderMock>;
	getRawOne: jest.Mock<Promise<unknown>>;
	getMany: jest.Mock<Promise<unknown[]>>;
	getRawMany: jest.Mock<Promise<unknown[]>>;
}

function createQueryBuilderMock(result: unknown[] = []): QueryBuilderMock {
	const builder = {} as QueryBuilderMock;
	for (const method of [
		"select",
		"addSelect",
		"distinct",
		"distinctOn",
		"innerJoin",
		"where",
		"andWhere",
		"orderBy",
		"addOrderBy",
		"setLock",
		"limit"
	] as const)
		builder[method] = jest.fn(() => builder);
	builder.getMany = jest.fn(() => Promise.resolve(result));
	builder.getRawOne = jest.fn(() => Promise.resolve(result[0]));
	builder.getRawMany = jest.fn(() => Promise.resolve(result));

	return builder;
}

function createManagerMock() {
	return {
		createQueryBuilder: jest.fn(),
		create: jest.fn((entity: new () => object, data: object) =>
			Object.assign(new entity(), data)
		),
		save: jest.fn((entity: unknown) => Promise.resolve(entity)),
		remove: jest.fn(() => Promise.resolve()),
		find: jest.fn(() => Promise.resolve<unknown[]>([])),
		maximum: jest.fn(() => Promise.resolve<number | null>(null)),
		findOne: jest.fn(() => Promise.resolve<unknown>(null))
	};
}

describe("SeriesService", () => {
	let service: SeriesService;
	let manager: ReturnType<typeof createManagerMock>;
	let splitsService: { replace: jest.Mock };

	beforeEach(async () => {
		manager = createManagerMock();
		splitsService = { replace: jest.fn().mockResolvedValue(undefined) };
		const moduleRef = await Test.createTestingModule({
			providers: [
				SeriesService,
				{ provide: SplitsService, useValue: splitsService }
			]
		}).compile();

		service = moduleRef.get(SeriesService);
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	function givenQueries(...results: unknown[][]): QueryBuilderMock[] {
		const builders = results.map(result => createQueryBuilderMock(result));
		for (const builder of builders)
			manager.createQueryBuilder.mockReturnValueOnce(builder);

		return builders;
	}

	function savedRows(): Transaction[] {
		return (manager.save.mock.calls as unknown as [unknown][])
			.map(([saved]) => saved)
			.filter(saved => Array.isArray(saved))
			.flat() as Transaction[];
	}

	function useClockAt(now: Date): void {
		jest.useFakeTimers({ now, doNotFake: ["nextTick", "setImmediate"] });
	}

	describe("create", () => {
		it("saves an open series of the user with its kind and total", async () => {
			const series = await service.create(
				manager as never,
				USER_ID,
				"installment",
				12
			);

			expect(manager.create).toHaveBeenCalledWith(TransactionSeries, {
				userId: USER_ID,
				kind: "installment",
				installmentTotal: 12,
				endedAt: null
			});
			expect(manager.save).toHaveBeenCalledWith(series);
		});
	});

	describe("lock", () => {
		it("locks the series together with its debtor series, ordered by id", async () => {
			const series = buildSeries({ debtorSeriesId: PHONE_ID });
			const debtorSeries = buildSeries({ id: PHONE_ID });
			manager.findOne.mockResolvedValue(series);
			manager.find.mockResolvedValue([series, debtorSeries]);

			await expect(
				service.lock(manager as never, RENT_ID)
			).resolves.toEqual({ series, debtorSeries });
			expect(manager.find).toHaveBeenCalledWith(TransactionSeries, {
				where: { id: In([RENT_ID, PHONE_ID]) },
				order: { id: "ASC" },
				lock: { mode: "pessimistic_write" }
			});
		});

		it("answers no debtor series when the series has none", async () => {
			const series = buildSeries({ debtorSeriesId: null });
			manager.findOne.mockResolvedValue(series);
			manager.find.mockResolvedValue([series]);

			await expect(
				service.lock(manager as never, RENT_ID)
			).resolves.toEqual({ series, debtorSeries: null });
		});

		it("answers null for a series that no longer exists", async () => {
			await expect(
				service.lock(manager as never, RENT_ID)
			).resolves.toBeNull();
		});

		it("throws when the debtor series changed before the lock", async () => {
			manager.findOne.mockResolvedValue(
				buildSeries({ debtorSeriesId: null })
			);
			manager.find.mockResolvedValue([
				buildSeries({ debtorSeriesId: PHONE_ID })
			]);

			await expect(
				service.lock(manager as never, RENT_ID)
			).rejects.toBeInstanceOf(SeriesDebtorChangedError);
		});
	});

	describe("end", () => {
		it("ends an open series now", async () => {
			useClockAt(NOW);
			const series = buildSeries({});

			await service.end(manager as never, series);

			expect(series.endedAt).toEqual(NOW);
			expect(manager.save).toHaveBeenCalledWith(series);
		});

		it("keeps the date of a series that already ended", async () => {
			const series = buildSeries({ endedAt: ENDED_AT });

			await service.end(manager as never, series);

			expect(series.endedAt).toBe(ENDED_AT);
			expect(manager.save).not.toHaveBeenCalled();
		});
	});

	describe("endIfCompleted", () => {
		it.each([
			[12, true],
			[11, false],
			[null, false]
		])(
			"with the installment %p ends the series: %p",
			async (number, ends) => {
				const series = buildSeries({
					kind: "installment",
					installmentTotal: 12
				});

				await service.endIfCompleted(manager as never, series, number);

				expect(series.endedAt !== null).toBe(ends);
			}
		);
	});

	describe("findLastPosition", () => {
		it("answers the position of the most recent row", async () => {
			const last = { year: 2027, month: 1, installmentNumber: 5 };
			const [builder] = givenQueries([last]);

			await expect(
				service.findLastPosition(manager as never, RENT_ID)
			).resolves.toBe(last);
			expect(builder.where).toHaveBeenCalledWith(
				"transaction.seriesId = :seriesId",
				{ seriesId: RENT_ID }
			);
			expect(builder.orderBy).toHaveBeenCalledWith("period.year", "DESC");
			expect(builder.addOrderBy).toHaveBeenCalledWith(
				"period.month",
				"DESC"
			);
		});

		it("answers null for a series without rows", async () => {
			givenQueries([]);

			await expect(
				service.findLastPosition(manager as never, RENT_ID)
			).resolves.toBeNull();
		});
	});

	describe("syncEnd", () => {
		it.each([
			["ends a cut series", true, true, 3, null, true],
			["ends a completed series", false, true, 8, null, true],
			["reopens an ended series", false, true, 3, ENDED_AT, false],
			[
				"keeps it ended if it does not reopen",
				false,
				false,
				3,
				ENDED_AT,
				true
			],
			["keeps an open series open", false, true, 3, null, false]
		])(
			"%s",
			async (_case, isCut, reopens, installmentNumber, endedAt, ends) => {
				givenQueries([{ year: 2026, month: 9, installmentNumber }]);
				const series = buildSeries({
					kind: "installment",
					installmentTotal: 8,
					endedAt
				});

				await service.syncEnd(manager as never, series, {
					isCut,
					reopens
				});

				expect(series.endedAt !== null).toBe(ends);
			}
		);
	});

	describe("lockRowsFrom", () => {
		it("locks the rows from the month by id and tells the one of the month apart", async () => {
			const september = buildRow({ id: "b1" });
			const october = buildRow({ id: "b2" });
			const [builder] = givenQueries(
				[september, october],
				[
					{ id: "b2", periodId: OCTOBER.id, year: 2026, month: 10 },
					{ id: "b1", periodId: SEPTEMBER.id, year: 2026, month: 9 }
				]
			);

			await expect(
				service.lockRowsFrom(manager as never, SEPTEMBER, RENT_ID)
			).resolves.toEqual({
				current: september,
				following: [october],
				periodIds: new Set([SEPTEMBER.id, OCTOBER.id])
			});
			expect(builder.andWhere).toHaveBeenCalledWith(
				"(period.year, period.month) >= (:year, :month)",
				{ year: 2026, month: 9 }
			);
			expect(builder.orderBy).toHaveBeenCalledWith(
				"transaction.id",
				"ASC"
			);
			expect(builder.setLock).toHaveBeenCalledWith(
				"pessimistic_write",
				undefined,
				["transaction"]
			);
		});

		it("answers no rows for a series without any from the month", async () => {
			givenQueries([]);

			await expect(
				service.lockRowsFrom(manager as never, SEPTEMBER, RENT_ID)
			).resolves.toEqual({
				current: null,
				following: [],
				periodIds: new Set()
			});
		});
	});

	describe("lockMonthsFrom", () => {
		it("locks for share the month and the following ones of the user by id and answers the following in order", async () => {
			const [builder] = givenQueries([
				NOVEMBER,
				SEPTEMBER,
				JANUARY,
				OCTOBER
			]);

			const months = await service.lockMonthsFrom(
				manager as never,
				SEPTEMBER
			);

			expect(months).toEqual([OCTOBER, NOVEMBER, JANUARY]);
			expect(manager.createQueryBuilder).toHaveBeenCalledWith(
				"Period",
				"period"
			);
			expect(builder.where).toHaveBeenCalledWith(
				"period.userId = :userId",
				{
					userId: USER_ID
				}
			);
			expect(builder.andWhere).toHaveBeenCalledWith(
				"(period.year, period.month) >= (:year, :month)",
				{ year: 2026, month: 9 }
			);
			expect(builder.orderBy).toHaveBeenCalledWith("period.id", "ASC");
			expect(builder.setLock).toHaveBeenCalledWith("pessimistic_read");
		});
	});

	describe("carryIntoPeriod", () => {
		const OCTOBER_SECTIONS = [
			{ id: OCTOBER_HOGAR, periodId: OCTOBER.id, code: "hogar" }
		];

		function givenCarry({
			series,
			latest,
			withRowAfter = [],
			sources
		}: {
			series: TransactionSeries[];
			latest: object[];
			withRowAfter?: string[];
			sources: Transaction[];
		}): QueryBuilderMock[] {
			const builders = givenQueries(
				series.map(({ id }) => ({ seriesId: id })),
				latest,
				withRowAfter.map(seriesId => ({ seriesId }))
			);
			manager.find
				.mockResolvedValueOnce(series)
				.mockResolvedValueOnce(OCTOBER_SECTIONS)
				.mockResolvedValueOnce(sources);

			return builders;
		}

		it("does nothing when no series has rows before the month", async () => {
			const [candidates] = givenQueries([]);

			await service.carryIntoPeriod(manager as never, OCTOBER);

			expect(candidates.where).toHaveBeenCalledWith(
				"period.userId = :userId",
				{
					userId: USER_ID
				}
			);
			expect(candidates.andWhere).toHaveBeenCalledWith(
				"(period.year, period.month) < (:year, :month)",
				{ year: 2026, month: 10 }
			);
			expect(manager.find).not.toHaveBeenCalled();
			expect(manager.save).not.toHaveBeenCalled();
		});

		it("locks the candidate series by id before reading their latest rows", async () => {
			const [, latestQuery] = givenCarry({
				series: [buildSeries({})],
				latest: [],
				sources: []
			});

			await service.carryIntoPeriod(manager as never, OCTOBER);

			expect(manager.find).toHaveBeenNthCalledWith(1, TransactionSeries, {
				where: { id: In([RENT_ID]) },
				order: { id: "ASC" },
				lock: { mode: "pessimistic_write" }
			});
			expect(manager.find.mock.invocationCallOrder[0]).toBeLessThan(
				latestQuery.getRawMany.mock.invocationCallOrder[0]
			);
			expect(latestQuery.distinctOn).toHaveBeenCalledWith([
				"transaction.seriesId"
			]);
			expect(latestQuery.orderBy).toHaveBeenCalledWith(
				"transaction.seriesId",
				"ASC"
			);
			expect(latestQuery.addOrderBy.mock.calls).toEqual([
				["period.year", "DESC"],
				["period.month", "DESC"],
				["transaction.createdAt", "DESC"],
				["transaction.id", "DESC"]
			]);
		});

		it("copies each carried row into the section with the same code, unpaid and numbered by distance, and ends the completed installment", async () => {
			const rent = buildSeries({});
			const phone = buildSeries({
				id: PHONE_ID,
				kind: "installment",
				installmentTotal: 6
			});
			const rentRow = buildRow({ id: "a1", seriesId: RENT_ID });
			const phoneRow = buildRow({
				id: "a2",
				seriesId: PHONE_ID,
				installmentNumber: 4,
				description: "Celular"
			});
			givenCarry({
				series: [rent, phone],
				latest: [
					{
						id: "a1",
						seriesId: RENT_ID,
						code: "hogar",
						year: 2026,
						month: 9,
						installmentNumber: null
					},
					{
						id: "a2",
						seriesId: PHONE_ID,
						code: "hogar",
						year: 2026,
						month: 8,
						installmentNumber: 4
					}
				],
				sources: [rentRow, phoneRow]
			});

			await service.carryIntoPeriod(manager as never, OCTOBER);

			expect(savedRows()).toEqual([
				expect.objectContaining({
					sectionId: OCTOBER_HOGAR,
					seriesId: RENT_ID,
					installmentNumber: null,
					description: "Arriendo",
					paid: false,
					paidAt: null
				}),
				expect.objectContaining({
					sectionId: OCTOBER_HOGAR,
					seriesId: PHONE_ID,
					installmentNumber: 6,
					description: "Celular"
				})
			]);
			expect(phone.endedAt).toBeInstanceOf(Date);
			expect(rent.endedAt).toBeNull();
		});

		it("skips a series without the section, an ended series without later rows and an installment past its total", async () => {
			const travel = buildSeries({ id: TRAVEL_ID });
			const ended = buildSeries({ endedAt: ENDED_AT });
			const phone = buildSeries({
				id: PHONE_ID,
				kind: "installment",
				installmentTotal: 6
			});
			givenCarry({
				series: [ended, phone, travel],
				latest: [
					{
						id: "a1",
						seriesId: RENT_ID,
						code: "hogar",
						year: 2026,
						month: 9,
						installmentNumber: null
					},
					{
						id: "a2",
						seriesId: PHONE_ID,
						code: "hogar",
						year: 2026,
						month: 9,
						installmentNumber: 6
					},
					{
						id: "a3",
						seriesId: TRAVEL_ID,
						code: "viajes",
						year: 2026,
						month: 9,
						installmentNumber: null
					}
				],
				sources: [
					buildRow({ id: "a1" }),
					buildRow({ id: "a2", seriesId: PHONE_ID }),
					buildRow({ id: "a3", seriesId: TRAVEL_ID })
				]
			});

			await service.carryIntoPeriod(manager as never, OCTOBER);

			expect(savedRows()).toEqual([]);
		});

		it("carries an ended series into an intermediate month that has rows after it", async () => {
			const ended = buildSeries({ endedAt: ENDED_AT });
			givenCarry({
				series: [ended],
				latest: [
					{
						id: "a1",
						seriesId: RENT_ID,
						code: "hogar",
						year: 2026,
						month: 9,
						installmentNumber: null
					}
				],
				withRowAfter: [RENT_ID],
				sources: [buildRow({ id: "a1" })]
			});

			await service.carryIntoPeriod(manager as never, OCTOBER);

			expect(savedRows()).toHaveLength(1);
			expect(ended.endedAt).toBe(ENDED_AT);
		});

		it("numbers the copies from zero in each section in the order of their source rows", async () => {
			const octoberSections = [
				...OCTOBER_SECTIONS,
				{ id: "viajes-octubre", periodId: OCTOBER.id, code: "viajes" }
			];
			const series = [RENT_ID, PHONE_ID, TRAVEL_ID].map(id =>
				buildSeries({ id })
			);
			const latest = (id: string, seriesId: string, code: string) => ({
				id,
				seriesId,
				code,
				year: 2026,
				month: 9,
				installmentNumber: null
			});
			givenQueries(
				series.map(({ id }) => ({ seriesId: id })),
				[
					latest("a1", RENT_ID, "hogar"),
					latest("a2", PHONE_ID, "viajes"),
					latest("a3", TRAVEL_ID, "hogar")
				],
				[]
			);
			manager.find
				.mockResolvedValueOnce(series)
				.mockResolvedValueOnce(octoberSections)
				.mockResolvedValueOnce([
					buildRow({ id: "a3", seriesId: TRAVEL_ID, sortOrder: 2 }),
					buildRow({ id: "a2", seriesId: PHONE_ID, sortOrder: 5 }),
					buildRow({ id: "a1", seriesId: RENT_ID, sortOrder: 8 })
				]);

			await service.carryIntoPeriod(manager as never, OCTOBER);

			expect(manager.find).toHaveBeenNthCalledWith(3, Transaction, {
				where: { id: In(["a1", "a2", "a3"]) },
				relations: { split: true },
				order: { sortOrder: "ASC", createdAt: "ASC", id: "ASC" }
			});
			expect(
				savedRows().map(({ seriesId, sectionId, sortOrder }) => [
					seriesId,
					sectionId,
					sortOrder
				])
			).toEqual([
				[TRAVEL_ID, OCTOBER_HOGAR, 0],
				[PHONE_ID, "viajes-octubre", 0],
				[RENT_ID, OCTOBER_HOGAR, 1]
			]);
		});
	});

	describe("copyIntoMonths", () => {
		it("copies the row into each month with the section, lists a month without it and stops past the total, ending the series", async () => {
			const series = buildSeries({
				kind: "installment",
				installmentTotal: 3
			});
			const row = buildRow({ installmentNumber: 1 });
			manager.find.mockResolvedValue([
				{ id: NOVEMBER_HOGAR, periodId: NOVEMBER.id, code: "hogar" }
			]);

			const propagation = await service.copyIntoMonths(
				manager as never,
				row,
				series,
				SEPTEMBER,
				[OCTOBER, NOVEMBER, JANUARY],
				"hogar"
			);

			expect(propagation).toEqual({
				applied: [{ year: 2026, month: 11 }],
				skipped: [{ year: 2026, month: 10 }]
			});
			expect(manager.find).toHaveBeenCalledWith("Section", {
				where: {
					code: "hogar",
					periodId: In([OCTOBER.id, NOVEMBER.id, JANUARY.id])
				},
				order: { id: "ASC" },
				lock: { mode: "pessimistic_read" }
			});
			expect(savedRows()).toEqual([
				expect.objectContaining({
					sectionId: NOVEMBER_HOGAR,
					installmentNumber: 3,
					paid: false
				})
			]);
			expect(series.endedAt).toBeInstanceOf(Date);
		});

		it("puts each copy after the last row of its section", async () => {
			manager.find.mockResolvedValue([
				{ id: OCTOBER_HOGAR, periodId: OCTOBER.id, code: "hogar" },
				{ id: NOVEMBER_HOGAR, periodId: NOVEMBER.id, code: "hogar" }
			]);
			manager.maximum
				.mockResolvedValueOnce(6)
				.mockResolvedValueOnce(null);

			await service.copyIntoMonths(
				manager as never,
				buildRow({ sortOrder: 3 }),
				buildSeries({}),
				SEPTEMBER,
				[OCTOBER, NOVEMBER],
				"hogar"
			);

			expect(manager.maximum.mock.calls).toEqual([
				[Transaction, "sortOrder", { sectionId: OCTOBER_HOGAR }],
				[Transaction, "sortOrder", { sectionId: NOVEMBER_HOGAR }]
			]);
			expect(savedRows().map(({ sortOrder }) => sortOrder)).toEqual([
				7, 0
			]);
		});

		it("copies nothing and locks nothing without following months", async () => {
			const propagation = await service.copyIntoMonths(
				manager as never,
				buildRow({}),
				buildSeries({}),
				SEPTEMBER,
				[],
				"hogar"
			);

			expect(propagation).toEqual({ applied: [], skipped: [] });
			expect(manager.find).not.toHaveBeenCalled();
		});
	});

	describe("applyToFollowing", () => {
		const octoberRow = buildRow({ id: "b1", sectionId: OCTOBER_HOGAR });
		const novemberRow = buildRow({ id: "b2", sectionId: NOVEMBER_HOGAR });

		function givenRowMonths(): void {
			givenQueries([
				{ id: "b2", periodId: NOVEMBER.id, year: 2026, month: 11 },
				{ id: "b1", periodId: OCTOBER.id, year: 2026, month: 10 }
			]);
		}

		it("applies the changes to each row in order and keeps the amount of a row with items", async () => {
			const rows = [buildRow(octoberRow), buildRow(novemberRow)];
			givenRowMonths();
			manager.find.mockResolvedValue([{ transactionId: "b2" }]);

			const propagation = await service.applyToFollowing(
				manager as never,
				rows,
				{ description: "Luz", amount: 1_000 },
				null
			);

			expect(propagation).toEqual({
				applied: [
					{ year: 2026, month: 10 },
					{ year: 2026, month: 11 }
				],
				skipped: []
			});
			expect(manager.find).toHaveBeenCalledWith(TransactionItem, {
				where: { transactionId: In(["b1", "b2"]) },
				select: { transactionId: true }
			});
			expect(
				rows.map(({ description, amount }) => [description, amount])
			).toEqual([
				["Luz", 1_000],
				["Luz", 950_000]
			]);
			expect(manager.save).toHaveBeenCalledWith(rows);
		});

		it("moves each row to the section with the code and skips a month without it", async () => {
			const rows = [buildRow(octoberRow), buildRow(novemberRow)];
			givenRowMonths();
			manager.find.mockResolvedValue([
				{
					id: "servicios-octubre",
					periodId: OCTOBER.id,
					code: "servicios"
				}
			]);

			const propagation = await service.applyToFollowing(
				manager as never,
				rows,
				{ description: "Agua" },
				"servicios"
			);

			expect(propagation).toEqual({
				applied: [{ year: 2026, month: 10 }],
				skipped: [{ year: 2026, month: 11 }]
			});
			expect(
				rows.map(({ sectionId, description }) => [
					sectionId,
					description
				])
			).toEqual([
				["servicios-octubre", "Agua"],
				[NOVEMBER_HOGAR, "Arriendo"]
			]);
		});

		it("replaces the split of the changed rows when it changes", async () => {
			const rows = [buildRow(octoberRow), buildRow(novemberRow)];
			givenRowMonths();

			await service.applyToFollowing(
				manager as never,
				rows,
				{ contactId: "c1", splitContactId: "c2" },
				null
			);

			expect(rows.map(({ contactId }) => contactId)).toEqual([
				"c1",
				"c1"
			]);
			expect(splitsService.replace).toHaveBeenCalledWith(
				manager,
				["b1", "b2"],
				"c2"
			);
		});

		it("does not look for items when the amount does not change", async () => {
			givenRowMonths();

			await service.applyToFollowing(
				manager as never,
				[buildRow(octoberRow), buildRow(novemberRow)],
				{ description: "Luz" },
				null
			);

			expect(manager.find).not.toHaveBeenCalled();
		});
	});

	describe("removeRows", () => {
		it("removes the rows and answers their months in order", async () => {
			const rows = [buildRow({ id: "b2" }), buildRow({ id: "b1" })];
			givenQueries([
				{ id: "b2", periodId: NOVEMBER.id, year: 2026, month: 11 },
				{ id: "b1", periodId: OCTOBER.id, year: 2026, month: 10 }
			]);

			await expect(
				service.removeRows(manager as never, rows)
			).resolves.toEqual({
				applied: [
					{ year: 2026, month: 10 },
					{ year: 2026, month: 11 }
				],
				skipped: []
			});
			expect(manager.remove).toHaveBeenCalledWith(rows);
		});

		it("answers no month for no rows without querying", async () => {
			await expect(
				service.removeRows(manager as never, [])
			).resolves.toEqual({
				applied: [],
				skipped: []
			});
			expect(manager.createQueryBuilder).not.toHaveBeenCalled();
		});
	});
});
