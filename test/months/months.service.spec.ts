import { Test } from "@nestjs/testing";
import { DataSource, EntityManager } from "typeorm";

import { MonthsService } from "../../src/months/months.service";
import { PeriodAlreadyExistsError } from "../../src/periods/periods.errors";
import { PeriodsService } from "../../src/periods/periods.service";
import { SectionsService } from "../../src/sections/sections.service";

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

describe("MonthsService", () => {
	let service: MonthsService;
	let manager: EntityManager;
	let calls: string[];
	let periodsService: { findNearest: jest.Mock; create: jest.Mock };
	let sectionsService: { copyToPeriod: jest.Mock };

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
			})
		};
		sectionsService = {
			copyToPeriod: jest.fn().mockResolvedValue(undefined)
		};
		const dataSource = {
			transaction: jest.fn((callback: (m: EntityManager) => unknown) =>
				callback(manager)
			)
		};

		const moduleRef = await Test.createTestingModule({
			providers: [
				MonthsService,
				{ provide: DataSource, useValue: dataSource },
				{ provide: PeriodsService, useValue: periodsService },
				{ provide: SectionsService, useValue: sectionsService }
			]
		}).compile();

		service = moduleRef.get(MonthsService);
	});

	it("looks up the nearest period before creating the new one", async () => {
		await service.create(USER_ID, 2026, 6);

		expect(calls).toEqual(["findNearest", "create"]);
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
	});

	it("propagates the duplicate error without copying", async () => {
		periodsService.create.mockRejectedValue(
			new PeriodAlreadyExistsError(2026, 6)
		);

		await expect(service.create(USER_ID, 2026, 6)).rejects.toBeInstanceOf(
			PeriodAlreadyExistsError
		);
		expect(sectionsService.copyToPeriod).not.toHaveBeenCalled();
	});
});
