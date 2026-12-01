import { Test } from "@nestjs/testing";

import { JwtAuthGuard } from "../../src/auth/guards/jwt-auth.guard";
import { PermissionsGuard } from "../../src/auth/guards/permissions.guard";
import type { AuthUser } from "../../src/auth/interfaces/auth-user.interface";
import { PeriodNotFoundError } from "../../src/periods/periods.errors";
import { PeriodsService } from "../../src/periods/periods.service";
import { CreateTransactionDto } from "../../src/transactions/dto/create-transaction.dto";
import { UpdateTransactionDto } from "../../src/transactions/dto/update-transaction.dto";
import { TransactionsController } from "../../src/transactions/transactions.controller";
import { TransactionsService } from "../../src/transactions/transactions.service";

const USER = { id: "3f1c2a9e-6b1d-4c3e-9a7f-2d5e8b0c4a11" } as AuthUser;
const PERIOD = { id: "8a2d5c10-1f4b-4e7a-b6c3-9d0e2f1a7b55" };
const SECTION_ID = "c4e1a7d2-52b8-4f0c-8a39-6e7d1b2f9c03";
const TRANSACTION_ID = "5d0c8f3e-7a21-4b6e-9f43-2c1d0e9b8a76";
const ROW = { id: TRANSACTION_ID, myShare: 475000, items: [] };

describe("TransactionsController", () => {
	let controller: TransactionsController;
	let periodsService: { findOne: jest.Mock };
	let transactionsService: {
		findAllByPeriod: jest.Mock;
		create: jest.Mock;
		update: jest.Mock;
		remove: jest.Mock;
	};

	beforeEach(async () => {
		periodsService = { findOne: jest.fn().mockResolvedValue(PERIOD) };
		transactionsService = {
			findAllByPeriod: jest.fn().mockResolvedValue([ROW]),
			create: jest.fn().mockResolvedValue(ROW),
			update: jest.fn().mockResolvedValue(ROW),
			remove: jest.fn().mockResolvedValue(undefined)
		};

		const moduleRef = await Test.createTestingModule({
			controllers: [TransactionsController],
			providers: [
				{ provide: PeriodsService, useValue: periodsService },
				{ provide: TransactionsService, useValue: transactionsService }
			]
		})
			.overrideGuard(JwtAuthGuard)
			.useValue({ canActivate: () => true })
			.overrideGuard(PermissionsGuard)
			.useValue({ canActivate: () => true })
			.compile();

		controller = moduleRef.get(TransactionsController);
	});

	it("lists the rows of the user's month", async () => {
		await expect(controller.findAll(USER, 2026, 9)).resolves.toEqual([ROW]);

		expect(periodsService.findOne).toHaveBeenCalledWith(USER.id, 2026, 9);
		expect(transactionsService.findAllByPeriod).toHaveBeenCalledWith(
			PERIOD.id
		);
	});

	it("creates a row in the user's month", async () => {
		const dto = {
			sectionId: SECTION_ID,
			description: "Arriendo",
			amount: 950000
		} as CreateTransactionDto;

		await expect(controller.create(USER, 2026, 9, dto, {})).resolves.toBe(
			ROW
		);

		expect(periodsService.findOne).toHaveBeenCalledWith(USER.id, 2026, 9);
		expect(transactionsService.create).toHaveBeenCalledWith(
			PERIOD,
			dto,
			undefined
		);
	});

	it("passes the scope of the query to the transactions service", async () => {
		const dto = { paid: true } as UpdateTransactionDto;

		await controller.create(USER, 2026, 9, {} as CreateTransactionDto, {
			scope: "following"
		});
		await controller.update(USER, 2026, 9, TRANSACTION_ID, dto, {
			scope: "following"
		});
		await controller.remove(USER, 2026, 9, TRANSACTION_ID, {
			scope: "following"
		});

		expect(transactionsService.create).toHaveBeenCalledWith(
			PERIOD,
			{},
			"following"
		);
		expect(transactionsService.update).toHaveBeenCalledWith(
			PERIOD,
			TRANSACTION_ID,
			dto,
			"following"
		);
		expect(transactionsService.remove).toHaveBeenCalledWith(
			PERIOD,
			TRANSACTION_ID,
			"following"
		);
	});

	it("updates a row of the user's month", async () => {
		const dto = { paid: true } as UpdateTransactionDto;

		await expect(
			controller.update(USER, 2026, 9, TRANSACTION_ID, dto, {})
		).resolves.toBe(ROW);

		expect(periodsService.findOne).toHaveBeenCalledWith(USER.id, 2026, 9);
		expect(transactionsService.update).toHaveBeenCalledWith(
			PERIOD,
			TRANSACTION_ID,
			dto,
			undefined
		);
	});

	it("removes a row of the user's month", async () => {
		await expect(
			controller.remove(USER, 2026, 9, TRANSACTION_ID, {})
		).resolves.toBeUndefined();

		expect(periodsService.findOne).toHaveBeenCalledWith(USER.id, 2026, 9);
		expect(transactionsService.remove).toHaveBeenCalledWith(
			PERIOD,
			TRANSACTION_ID,
			undefined
		);
	});

	it("propagates PeriodNotFoundError without calling the transactions service", async () => {
		periodsService.findOne.mockRejectedValue(
			new PeriodNotFoundError(2026, 9)
		);

		await expect(controller.findAll(USER, 2026, 9)).rejects.toBeInstanceOf(
			PeriodNotFoundError
		);
		await expect(
			controller.create(USER, 2026, 9, {} as CreateTransactionDto, {})
		).rejects.toBeInstanceOf(PeriodNotFoundError);
		await expect(
			controller.update(USER, 2026, 9, TRANSACTION_ID, {}, {})
		).rejects.toBeInstanceOf(PeriodNotFoundError);
		await expect(
			controller.remove(USER, 2026, 9, TRANSACTION_ID, {})
		).rejects.toBeInstanceOf(PeriodNotFoundError);
		expect(transactionsService.findAllByPeriod).not.toHaveBeenCalled();
		expect(transactionsService.create).not.toHaveBeenCalled();
		expect(transactionsService.update).not.toHaveBeenCalled();
		expect(transactionsService.remove).not.toHaveBeenCalled();
	});
});
