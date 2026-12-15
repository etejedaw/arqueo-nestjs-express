import { Test } from "@nestjs/testing";
import { DataSource, EntityManager } from "typeorm";

import { SummaryOutOfRangeError } from "../../src/months/months.errors";
import { MonthsService } from "../../src/months/months.service";
import {
	PeriodAlreadyExistsError,
	PeriodNotFoundError
} from "../../src/periods/periods.errors";
import { PeriodsService } from "../../src/periods/periods.service";
import { SectionsService } from "../../src/sections/sections.service";
import { TransactionsService } from "../../src/transactions/transactions.service";

const USER_ID = "3f1c2a9e-6b1d-4c3e-9a7f-2d5e8b0c4a11";
const SOURCE = {
	id: "8a2d5c10-1f4b-4e7a-b6c3-9d0e2f1a7b55",
	year: 2026,
	month: 5
};
const CREATED = {
	id: "c4e1a7d2-52b8-4f0c-8a39-6e7d1b2f9c03",
	year: 2026,
	month: 6
};
const HOGAR = {
	id: "1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b",
	periodId: SOURCE.id,
	code: "hogar",
	name: "Hogar",
	description: null,
	type: "expense",
	sortOrder: 0,
	countsInTotal: true,
	shareType: "percent",
	shareValue: 50
};
const SUELDO = {
	...HOGAR,
	id: "0a1b2c3d-4e5f-4061-8728-394a5b6c7d8e",
	code: "sueldo",
	name: "Sueldo",
	type: "income",
	shareValue: 100
};
const ARRIENDO = {
	id: "5d0c8f3e-7a21-4b6e-9f43-2c1d0e9b8a76",
	sectionId: HOGAR.id,
	amount: 950_000,
	myShare: 475_000,
	paid: false,
	items: []
};
const PAGO = {
	id: "6e1d9f4a-8b32-4c7f-a054-3d2e1f0a9b87",
	sectionId: SUELDO.id,
	amount: 3_278_656,
	myShare: 3_278_656,
	paid: true,
	items: []
};

describe("MonthsService", () => {
	let service: MonthsService;
	let manager: EntityManager;
	let calls: string[];
	let dataSource: { transaction: jest.Mock };
	let periodsService: {
		findNearest: jest.Mock;
		create: jest.Mock;
		findOne: jest.Mock;
	};
	let sectionsService: {
		copyToPeriod: jest.Mock;
		findAllByPeriod: jest.Mock;
	};
	let transactionsService: {
		findAllByPeriod: jest.Mock;
		carryIntoPeriod: jest.Mock;
	};

	beforeEach(async () => {
		calls = [];
		manager = {} as EntityManager;
		periodsService = {
			findNearest: jest.fn().mockImplementation(() => {
				calls.push("findNearest");
				return Promise.resolve(SOURCE);
			}),
			create: jest.fn().mockImplementation(() => {
				calls.push("create");
				return Promise.resolve(CREATED);
			}),
			findOne: jest.fn().mockImplementation(() => {
				calls.push("findOne");
				return Promise.resolve(SOURCE);
			})
		};
		sectionsService = {
			copyToPeriod: jest.fn().mockImplementation(() => {
				calls.push("copyToPeriod");
				return Promise.resolve();
			}),
			findAllByPeriod: jest.fn().mockImplementation(() => {
				calls.push("findAllSections");
				return Promise.resolve([SUELDO, HOGAR]);
			})
		};
		transactionsService = {
			findAllByPeriod: jest.fn().mockImplementation(() => {
				calls.push("findAllRows");
				return Promise.resolve([ARRIENDO, PAGO]);
			}),
			carryIntoPeriod: jest.fn().mockImplementation(() => {
				calls.push("carryIntoPeriod");
				return Promise.resolve();
			})
		};
		dataSource = {
			transaction: jest.fn((...args: unknown[]) => {
				calls.push("transaction");
				const callback = args.at(-1) as (m: EntityManager) => unknown;
				return callback(manager);
			})
		};

		const moduleRef = await Test.createTestingModule({
			providers: [
				MonthsService,
				{ provide: DataSource, useValue: dataSource },
				{ provide: PeriodsService, useValue: periodsService },
				{ provide: SectionsService, useValue: sectionsService },
				{ provide: TransactionsService, useValue: transactionsService }
			]
		}).compile();

		service = moduleRef.get(MonthsService);
	});

	it("looks up the nearest period, creates the new one, copies its sections and then carries the series", async () => {
		await service.create(USER_ID, 2026, 6);

		expect(calls).toEqual([
			"transaction",
			"findNearest",
			"create",
			"copyToPeriod",
			"carryIntoPeriod"
		]);
	});

	it("carries the series into the created period in the same transaction", async () => {
		await service.create(USER_ID, 2026, 6);

		expect(transactionsService.carryIntoPeriod).toHaveBeenCalledWith(
			CREATED,
			manager
		);
	});

	it("passes the transaction manager to the three methods", async () => {
		await service.create(USER_ID, 2026, 6);

		expect(periodsService.findNearest).toHaveBeenCalledWith(
			USER_ID,
			2026,
			6,
			manager
		);
		expect(periodsService.create).toHaveBeenCalledWith(
			USER_ID,
			2026,
			6,
			manager
		);
		expect(sectionsService.copyToPeriod).toHaveBeenCalledWith(
			USER_ID,
			SOURCE.id,
			CREATED.id,
			manager
		);
	});

	it("returns the created period", async () => {
		await expect(service.create(USER_ID, 2026, 6)).resolves.toBe(CREATED);
	});

	it("does not copy sections when there is no source period", async () => {
		periodsService.findNearest.mockResolvedValue(null);

		await expect(service.create(USER_ID, 2026, 6)).resolves.toBe(CREATED);
		expect(sectionsService.copyToPeriod).not.toHaveBeenCalled();
		expect(transactionsService.carryIntoPeriod).not.toHaveBeenCalled();
	});

	it("propagates the duplicate error without copying", async () => {
		periodsService.create.mockRejectedValue(
			new PeriodAlreadyExistsError(2026, 6)
		);

		await expect(service.create(USER_ID, 2026, 6)).rejects.toBeInstanceOf(
			PeriodAlreadyExistsError
		);
		expect(sectionsService.copyToPeriod).not.toHaveBeenCalled();
		expect(transactionsService.carryIntoPeriod).not.toHaveBeenCalled();
	});

	describe("summarize", () => {
		it("summarizes the sections and the rows of the user's month", async () => {
			await expect(service.summarize(USER_ID, 2026, 5)).resolves.toEqual({
				sections: [
					{
						id: SUELDO.id,
						code: "sueldo",
						name: "Sueldo",
						type: "income",
						countsInTotal: true,
						total: 3_278_656,
						myShare: 3_278_656,
						rowCount: 1,
						paidCount: 1,
						percentOfIncome: 100
					},
					{
						id: HOGAR.id,
						code: "hogar",
						name: "Hogar",
						type: "expense",
						countsInTotal: true,
						total: 950_000,
						myShare: 475_000,
						rowCount: 1,
						paidCount: 0,
						percentOfIncome: 14.5
					}
				],
				income: 3_278_656,
				expenses: 475_000,
				balance: 2_803_656,
				pendingExpenses: 475_000,
				balancePercentOfIncome: 85.5
			});
			expect(periodsService.findOne).toHaveBeenCalledWith(
				USER_ID,
				2026,
				5,
				manager
			);
		});

		it("reads the month, the sections and the rows in one repeatable read transaction", async () => {
			await service.summarize(USER_ID, 2026, 5);

			expect(dataSource.transaction).toHaveBeenCalledTimes(1);
			expect(dataSource.transaction).toHaveBeenCalledWith(
				"REPEATABLE READ",
				expect.any(Function)
			);
			expect(periodsService.findOne).toHaveBeenCalledWith(
				USER_ID,
				2026,
				5,
				manager
			);
			expect(sectionsService.findAllByPeriod).toHaveBeenCalledWith(
				SOURCE.id,
				manager
			);
			expect(transactionsService.findAllByPeriod).toHaveBeenCalledWith(
				SOURCE.id,
				manager
			);
		});

		it("finds the month as the first read of the transaction", async () => {
			await service.summarize(USER_ID, 2026, 5);

			expect(calls).toEqual([
				"transaction",
				"findOne",
				"findAllSections",
				"findAllRows"
			]);
		});

		it("propagates the missing month without reading sections or rows", async () => {
			periodsService.findOne.mockRejectedValue(
				new PeriodNotFoundError(2026, 5)
			);

			await expect(
				service.summarize(USER_ID, 2026, 5)
			).rejects.toBeInstanceOf(PeriodNotFoundError);
			expect(sectionsService.findAllByPeriod).not.toHaveBeenCalled();
			expect(transactionsService.findAllByPeriod).not.toHaveBeenCalled();
		});

		it("answers a month without sections with zeros", async () => {
			sectionsService.findAllByPeriod.mockResolvedValue([]);
			transactionsService.findAllByPeriod.mockResolvedValue([]);

			await expect(service.summarize(USER_ID, 2026, 5)).resolves.toEqual({
				sections: [],
				income: 0,
				expenses: 0,
				balance: 0,
				pendingExpenses: 0,
				balancePercentOfIncome: null
			});
		});

		it("throws SummaryOutOfRangeError when the pending expenses leave the safe integers", async () => {
			transactionsService.findAllByPeriod.mockResolvedValue([
				{ ...ARRIENDO, amount: 0, myShare: Number.MAX_SAFE_INTEGER },
				{ ...ARRIENDO, amount: 0, myShare: 1 },
				{ ...ARRIENDO, amount: 0, myShare: -1, paid: true }
			]);

			await expect(
				service.summarize(USER_ID, 2026, 5)
			).rejects.toBeInstanceOf(SummaryOutOfRangeError);
		});

		it("throws SummaryOutOfRangeError when a total leaves the safe integers", async () => {
			transactionsService.findAllByPeriod.mockResolvedValue([
				{ ...PAGO, amount: Number.MAX_SAFE_INTEGER, myShare: 0 },
				{ ...PAGO, amount: 1, myShare: 0 }
			]);

			await expect(
				service.summarize(USER_ID, 2026, 5)
			).rejects.toBeInstanceOf(SummaryOutOfRangeError);
		});
	});
});
