import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { EntityManager, LessThan, MoreThan } from "typeorm";

import { Period } from "../../src/periods/entities/period.entity";
import {
	InvalidPeriodError,
	PeriodAlreadyExistsError,
	PeriodNotFoundError
} from "../../src/periods/periods.errors";
import { PeriodsService } from "../../src/periods/periods.service";

const USER_ID = "3f1c2a9e-6b1d-4c3e-9a7f-2d5e8b0c4a11";
const TIMESTAMP = new Date("2026-09-01T12:00:00.000Z");
const PERIOD_ID = "7d2b4c6e-8f1a-4b3c-9d5e-0a1b2c3d4e5f";

function buildPeriod(overrides: Partial<Period> = {}): Period {
	return Object.assign(new Period(), {
		id: "8a2d5c10-1f4b-4e7a-b6c3-9d0e2f1a7b55",
		userId: USER_ID,
		year: 2026,
		month: 5,
		createdAt: TIMESTAMP,
		updatedAt: TIMESTAMP,
		...overrides
	});
}

interface InsertBuilderMock {
	insert: jest.Mock<InsertBuilderMock>;
	values: jest.Mock<InsertBuilderMock>;
	orIgnore: jest.Mock<InsertBuilderMock>;
	execute: jest.Mock<Promise<{ raw: unknown[] }>>;
}

function createInsertBuilderMock(raw: unknown[]): InsertBuilderMock {
	const builder: InsertBuilderMock = {
		insert: jest.fn(() => builder),
		values: jest.fn(() => builder),
		orIgnore: jest.fn(() => builder),
		execute: jest.fn(() => Promise.resolve({ raw }))
	};

	return builder;
}

function createRepositoryMock(insertedRows: unknown[] = [{ id: PERIOD_ID }]) {
	const insertBuilder = createInsertBuilderMock(insertedRows);
	const findOne = jest.fn();

	return {
		find: jest.fn(),
		findOne,
		create: jest.fn((data: Partial<Period>) => buildPeriod(data)),
		createQueryBuilder: jest.fn(() => insertBuilder),
		insertBuilder,
		delete: jest.fn().mockResolvedValue({ affected: 1 }),
		manager: {
			findOne: jest.fn(
				(_entity: unknown, options: unknown) =>
					findOne(options) as unknown
			)
		}
	};
}

describe("PeriodsService", () => {
	let service: PeriodsService;
	let repository: ReturnType<typeof createRepositoryMock>;

	beforeEach(async () => {
		repository = createRepositoryMock();

		const moduleRef = await Test.createTestingModule({
			providers: [
				PeriodsService,
				{ provide: getRepositoryToken(Period), useValue: repository }
			]
		}).compile();

		service = moduleRef.get(PeriodsService);
	});

	describe("findAll", () => {
		it("returns the periods of the user ordered by year and month", async () => {
			const periods = [buildPeriod({ month: 4 }), buildPeriod()];
			repository.find.mockResolvedValue(periods);

			await expect(service.findAll(USER_ID)).resolves.toBe(periods);
			expect(repository.find).toHaveBeenCalledWith({
				where: { userId: USER_ID },
				order: { year: "ASC", month: "ASC" }
			});
		});
	});

	describe("findOne", () => {
		it("returns the period of the user", async () => {
			const period = buildPeriod();
			repository.findOne.mockResolvedValue(period);

			await expect(service.findOne(USER_ID, 2026, 5)).resolves.toBe(
				period
			);
			expect(repository.findOne).toHaveBeenCalledWith({
				where: { userId: USER_ID, year: 2026, month: 5 }
			});
		});

		it("throws PeriodNotFoundError when it does not exist", async () => {
			repository.findOne.mockResolvedValue(null);

			await expect(service.findOne(USER_ID, 2026, 5)).rejects.toThrow(
				PeriodNotFoundError
			);
		});

		it.each([
			[1999, 5],
			[2101, 5],
			[2026, 0],
			[2026, 13]
		])("throws InvalidPeriodError for %i-%i", async (year, month) => {
			await expect(service.findOne(USER_ID, year, month)).rejects.toThrow(
				InvalidPeriodError
			);
			expect(repository.findOne).not.toHaveBeenCalled();
		});

		it("reads with the default manager of the repository", async () => {
			repository.findOne.mockResolvedValue(buildPeriod());

			await service.findOne(USER_ID, 2026, 5);

			expect(repository.manager.findOne).toHaveBeenCalledWith(Period, {
				where: { userId: USER_ID, year: 2026, month: 5 }
			});
		});

		it("reads through the given manager", async () => {
			const period = buildPeriod();
			const manager = { findOne: jest.fn().mockResolvedValue(period) };

			await expect(
				service.findOne(
					USER_ID,
					2026,
					5,
					manager as unknown as EntityManager
				)
			).resolves.toBe(period);
			expect(manager.findOne).toHaveBeenCalledWith(Period, {
				where: { userId: USER_ID, year: 2026, month: 5 }
			});
			expect(repository.findOne).not.toHaveBeenCalled();
			expect(repository.manager.findOne).not.toHaveBeenCalled();
		});

		it("throws PeriodNotFoundError when the given manager does not find it", async () => {
			const manager = { findOne: jest.fn().mockResolvedValue(null) };

			await expect(
				service.findOne(
					USER_ID,
					2026,
					5,
					manager as unknown as EntityManager
				)
			).rejects.toThrow(PeriodNotFoundError);
		});
	});

	describe("create", () => {
		it("inserts a new period for the user and returns it", async () => {
			const period = await service.create(USER_ID, 2026, 5);

			expect(repository.create).toHaveBeenCalledWith({
				userId: USER_ID,
				year: 2026,
				month: 5
			});
			expect(repository.insertBuilder.values).toHaveBeenCalledWith(
				period
			);
			expect(repository.insertBuilder.orIgnore).toHaveBeenCalled();
			expect(period).toMatchObject({
				userId: USER_ID,
				year: 2026,
				month: 5
			});
		});

		it("throws PeriodAlreadyExistsError when the insert skips a duplicate", async () => {
			repository.insertBuilder.execute.mockResolvedValue({ raw: [] });

			await expect(service.create(USER_ID, 2026, 5)).rejects.toThrow(
				PeriodAlreadyExistsError
			);
		});

		it.each([
			[1999, 5],
			[2101, 5],
			[2026, 0],
			[2026, 13]
		])("throws InvalidPeriodError for %i-%i", async (year, month) => {
			await expect(service.create(USER_ID, year, month)).rejects.toThrow(
				InvalidPeriodError
			);
			expect(repository.createQueryBuilder).not.toHaveBeenCalled();
		});

		it("runs on the repository of the manager when one is passed", async () => {
			const managerRepository = createRepositoryMock();
			const getRepository = jest.fn().mockReturnValue(managerRepository);
			const manager = { getRepository } as unknown as EntityManager;

			await service.create(USER_ID, 2026, 5, manager);

			expect(getRepository).toHaveBeenCalledWith(Period);
			expect(
				managerRepository.insertBuilder.execute
			).toHaveBeenCalledTimes(1);
			expect(repository.createQueryBuilder).not.toHaveBeenCalled();
		});
	});

	describe("findNearest", () => {
		it("returns the latest previous period when there is one", async () => {
			const previous = buildPeriod({ month: 3 });
			repository.findOne.mockResolvedValueOnce(previous);

			await expect(service.findNearest(USER_ID, 2026, 5)).resolves.toBe(
				previous
			);
			expect(repository.findOne).toHaveBeenCalledTimes(1);
			expect(repository.findOne).toHaveBeenCalledWith(
				expect.objectContaining({
					order: { year: "DESC", month: "DESC" }
				})
			);
		});

		it("returns the first later period when there is no previous one", async () => {
			const next = buildPeriod({ month: 8 });
			repository.findOne
				.mockResolvedValueOnce(null)
				.mockResolvedValueOnce(next);

			await expect(service.findNearest(USER_ID, 2026, 5)).resolves.toBe(
				next
			);
			expect(repository.findOne).toHaveBeenCalledTimes(2);
			expect(repository.findOne).toHaveBeenLastCalledWith(
				expect.objectContaining({
					order: { year: "ASC", month: "ASC" }
				})
			);
		});

		it("returns null when the user has no other period", async () => {
			repository.findOne.mockResolvedValue(null);

			await expect(
				service.findNearest(USER_ID, 2026, 5)
			).resolves.toBeNull();
		});

		it("excludes the given period itself from both searches", async () => {
			repository.findOne.mockResolvedValue(null);

			await service.findNearest(USER_ID, 2026, 5);

			expect(repository.findOne).toHaveBeenNthCalledWith(
				1,
				expect.objectContaining({
					where: [
						{ userId: USER_ID, year: LessThan(2026) },
						{ userId: USER_ID, year: 2026, month: LessThan(5) }
					]
				})
			);
			expect(repository.findOne).toHaveBeenNthCalledWith(
				2,
				expect.objectContaining({
					where: [
						{ userId: USER_ID, year: MoreThan(2026) },
						{ userId: USER_ID, year: 2026, month: MoreThan(5) }
					]
				})
			);
		});

		it("runs on the repository of the manager when one is passed", async () => {
			const managerRepository = createRepositoryMock();
			managerRepository.findOne.mockResolvedValue(null);
			const getRepository = jest.fn().mockReturnValue(managerRepository);
			const manager = { getRepository } as unknown as EntityManager;

			await service.findNearest(USER_ID, 2026, 5, manager);

			expect(getRepository).toHaveBeenCalledWith(Period);
			expect(managerRepository.findOne).toHaveBeenCalledTimes(2);
			expect(repository.findOne).not.toHaveBeenCalled();
		});
	});

	describe("remove", () => {
		it("deletes the period of the user", async () => {
			const period = buildPeriod();
			repository.findOne.mockResolvedValue(period);

			await service.remove(USER_ID, 2026, 5);

			expect(repository.delete).toHaveBeenCalledWith({ id: period.id });
		});

		it("throws PeriodNotFoundError when it does not exist", async () => {
			repository.findOne.mockResolvedValue(null);

			await expect(service.remove(USER_ID, 2026, 5)).rejects.toThrow(
				PeriodNotFoundError
			);
			expect(repository.delete).not.toHaveBeenCalled();
		});
	});
});
