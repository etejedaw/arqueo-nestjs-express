import { Test } from "@nestjs/testing";
import { In } from "typeorm";

import { ExpenseSplit } from "../../../src/transactions/splits/entities/expense-split.entity";
import { SplitsService } from "../../../src/transactions/splits/splits.service";

const IDS = ["t1", "t2"];

describe("SplitsService", () => {
	let service: SplitsService;
	const manager = {
		find: jest.fn(),
		delete: jest.fn().mockResolvedValue({}),
		insert: jest.fn().mockResolvedValue({})
	};

	beforeEach(async () => {
		jest.clearAllMocks();
		const moduleRef = await Test.createTestingModule({
			providers: [SplitsService]
		}).compile();

		service = moduleRef.get(SplitsService);
	});

	it("finds the splits of the rows", async () => {
		const splits = [{ transactionId: "t1", contactId: "c1" }];
		manager.find.mockResolvedValue(splits);

		await expect(service.findAll(manager as never, IDS)).resolves.toBe(
			splits
		);
		expect(manager.find).toHaveBeenCalledWith(ExpenseSplit, {
			where: { transactionId: In(IDS) }
		});
	});

	it("deletes the splits of the rows before inserting the new ones", async () => {
		await service.replace(manager as never, IDS, "c1");

		expect(manager.delete).toHaveBeenCalledWith(ExpenseSplit, {
			transactionId: In(IDS)
		});
		expect(manager.insert).toHaveBeenCalledWith(ExpenseSplit, [
			{ transactionId: "t1", contactId: "c1" },
			{ transactionId: "t2", contactId: "c1" }
		]);
		expect(manager.delete.mock.invocationCallOrder[0]).toBeLessThan(
			manager.insert.mock.invocationCallOrder[0]
		);
	});

	it("only deletes them with null", async () => {
		await service.replace(manager as never, IDS, null);

		expect(manager.delete).toHaveBeenCalledTimes(1);
		expect(manager.insert).not.toHaveBeenCalled();
	});

	it("queries nothing without rows", async () => {
		await expect(service.findAll(manager as never, [])).resolves.toEqual(
			[]
		);
		await service.replace(manager as never, [], "c1");

		expect(manager.find).not.toHaveBeenCalled();
		expect(manager.delete).not.toHaveBeenCalled();
		expect(manager.insert).not.toHaveBeenCalled();
	});
});
