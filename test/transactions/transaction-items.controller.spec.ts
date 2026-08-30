import { Test } from "@nestjs/testing";

import { JwtAuthGuard } from "../../src/auth/guards/jwt-auth.guard";
import { PermissionsGuard } from "../../src/auth/guards/permissions.guard";
import type { AuthUser } from "../../src/auth/interfaces/auth-user.interface";
import { PeriodNotFoundError } from "../../src/periods/periods.errors";
import { PeriodsService } from "../../src/periods/periods.service";
import { CreateTransactionItemDto } from "../../src/transactions/dto/create-transaction-item.dto";
import { UpdateTransactionItemDto } from "../../src/transactions/dto/update-transaction-item.dto";
import { TransactionItemsController } from "../../src/transactions/transaction-items.controller";
import { TransactionItemsService } from "../../src/transactions/transaction-items.service";

const USER = { id: "3f1c2a9e-6b1d-4c3e-9a7f-2d5e8b0c4a11" } as AuthUser;
const PERIOD = { id: "8a2d5c10-1f4b-4e7a-b6c3-9d0e2f1a7b55" };
const TRANSACTION_ID = "5d0c8f3e-7a21-4b6e-9f43-2c1d0e9b8a76";
const ITEM_ID = "1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b";
const ROW = { id: TRANSACTION_ID, myShare: 22995, items: [] };

describe("TransactionItemsController", () => {
	let controller: TransactionItemsController;
	let periodsService: { findOne: jest.Mock };
	let transactionItemsService: {
		create: jest.Mock;
		update: jest.Mock;
		remove: jest.Mock;
	};

	beforeEach(async () => {
		periodsService = { findOne: jest.fn().mockResolvedValue(PERIOD) };
		transactionItemsService = {
			create: jest.fn().mockResolvedValue(ROW),
			update: jest.fn().mockResolvedValue(ROW),
			remove: jest.fn().mockResolvedValue(undefined)
		};

		const moduleRef = await Test.createTestingModule({
			controllers: [TransactionItemsController],
			providers: [
				{ provide: PeriodsService, useValue: periodsService },
				{
					provide: TransactionItemsService,
					useValue: transactionItemsService
				}
			]
		})
			.overrideGuard(JwtAuthGuard)
			.useValue({ canActivate: () => true })
			.overrideGuard(PermissionsGuard)
			.useValue({ canActivate: () => true })
			.compile();

		controller = moduleRef.get(TransactionItemsController);
	});

	it("adds an item to a row of the user's month and answers the whole row", async () => {
		const dto = {
			description: "Supermercado",
			amount: 45990,
			date: "2026-09-03"
		} as CreateTransactionItemDto;

		await expect(
			controller.create(USER, 2026, 9, TRANSACTION_ID, dto)
		).resolves.toBe(ROW);

		expect(periodsService.findOne).toHaveBeenCalledWith(USER.id, 2026, 9);
		expect(transactionItemsService.create).toHaveBeenCalledWith(
			PERIOD.id,
			TRANSACTION_ID,
			dto
		);
	});

	it("updates an item of a row of the user's month and answers the whole row", async () => {
		const dto = { amount: 50000 } as UpdateTransactionItemDto;

		await expect(
			controller.update(USER, 2026, 9, TRANSACTION_ID, ITEM_ID, dto)
		).resolves.toBe(ROW);

		expect(periodsService.findOne).toHaveBeenCalledWith(USER.id, 2026, 9);
		expect(transactionItemsService.update).toHaveBeenCalledWith(
			PERIOD.id,
			TRANSACTION_ID,
			ITEM_ID,
			dto
		);
	});

	it("removes an item of a row of the user's month", async () => {
		await expect(
			controller.remove(USER, 2026, 9, TRANSACTION_ID, ITEM_ID)
		).resolves.toBeUndefined();

		expect(periodsService.findOne).toHaveBeenCalledWith(USER.id, 2026, 9);
		expect(transactionItemsService.remove).toHaveBeenCalledWith(
			PERIOD.id,
			TRANSACTION_ID,
			ITEM_ID
		);
	});

	it("propagates PeriodNotFoundError without calling the items service", async () => {
		periodsService.findOne.mockRejectedValue(
			new PeriodNotFoundError(2026, 9)
		);

		await expect(
			controller.create(
				USER,
				2026,
				9,
				TRANSACTION_ID,
				{} as CreateTransactionItemDto
			)
		).rejects.toBeInstanceOf(PeriodNotFoundError);
		await expect(
			controller.update(USER, 2026, 9, TRANSACTION_ID, ITEM_ID, {})
		).rejects.toBeInstanceOf(PeriodNotFoundError);
		await expect(
			controller.remove(USER, 2026, 9, TRANSACTION_ID, ITEM_ID)
		).rejects.toBeInstanceOf(PeriodNotFoundError);
		expect(transactionItemsService.create).not.toHaveBeenCalled();
		expect(transactionItemsService.update).not.toHaveBeenCalled();
		expect(transactionItemsService.remove).not.toHaveBeenCalled();
	});
});
