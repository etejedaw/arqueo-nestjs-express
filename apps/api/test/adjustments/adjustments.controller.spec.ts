import { Test } from "@nestjs/testing";

import { AdjustmentsController } from "../../src/adjustments/adjustments.controller";
import { AdjustmentsService } from "../../src/adjustments/adjustments.service";
import { JwtAuthGuard } from "../../src/auth/guards/jwt-auth.guard";
import type { AuthUser } from "../../src/auth/interfaces/auth-user.interface";
import { PeriodNotFoundError } from "../../src/periods/periods.errors";
import { PeriodsService } from "../../src/periods/periods.service";

const PERIOD = { id: "7a1d5c2e-0b3f-4e8a-9c64-1f2d3e4a5b6c" };
const ADJUSTMENT = { id: "5d0c8f3e-7a21-4b6e-9f43-2c1d0e9b8a76" };
const USER: AuthUser = {
	id: "3f1c2a9e-6b1d-4c3e-9a7f-2d5e8b0c4a11",
	name: "Ada",
	email: "ada@arqueo.local",
	isAdmin: false,
	role: "user"
};

describe("AdjustmentsController", () => {
	let controller: AdjustmentsController;
	const adjustmentsService = {
		create: jest.fn().mockResolvedValue(ADJUSTMENT),
		update: jest.fn().mockResolvedValue(ADJUSTMENT),
		remove: jest.fn().mockResolvedValue(undefined)
	};
	const periodsService = { findOne: jest.fn() };

	beforeEach(async () => {
		jest.clearAllMocks();
		periodsService.findOne.mockResolvedValue(PERIOD);
		const moduleRef = await Test.createTestingModule({
			controllers: [AdjustmentsController],
			providers: [
				{ provide: AdjustmentsService, useValue: adjustmentsService },
				{ provide: PeriodsService, useValue: periodsService }
			]
		})
			.overrideGuard(JwtAuthGuard)
			.useValue({ canActivate: () => true })
			.compile();

		controller = moduleRef.get(AdjustmentsController);
	});

	it("creates an adjustment in the user's month, which the service locks", async () => {
		const dto = {
			contactId: "aa11bb22-cc33-4d44-8e55-ff6677889900",
			description: "Remanente",
			amount: 1
		};

		await expect(controller.create(USER, 2026, 12, dto)).resolves.toBe(
			ADJUSTMENT
		);
		expect(adjustmentsService.create).toHaveBeenCalledWith(
			USER.id,
			2026,
			12,
			dto
		);
	});

	it("updates an adjustment of the user's month", async () => {
		await expect(
			controller.update(USER, 2026, 12, ADJUSTMENT.id, { amount: 2 })
		).resolves.toBe(ADJUSTMENT);
		expect(periodsService.findOne).toHaveBeenCalledWith(USER.id, 2026, 12);
		expect(adjustmentsService.update).toHaveBeenCalledWith(
			PERIOD.id,
			ADJUSTMENT.id,
			{ amount: 2 }
		);
	});

	it("removes an adjustment of the user's month", async () => {
		await controller.remove(USER, 2026, 12, ADJUSTMENT.id);

		expect(periodsService.findOne).toHaveBeenCalledWith(USER.id, 2026, 12);
		expect(adjustmentsService.remove).toHaveBeenCalledWith(
			PERIOD.id,
			ADJUSTMENT.id
		);
	});

	it("propagates PeriodNotFoundError without calling the adjustments service", async () => {
		periodsService.findOne.mockRejectedValue(
			new PeriodNotFoundError(2026, 12)
		);

		await expect(
			controller.update(USER, 2026, 12, ADJUSTMENT.id, {})
		).rejects.toBeInstanceOf(PeriodNotFoundError);
		await expect(
			controller.remove(USER, 2026, 12, ADJUSTMENT.id)
		).rejects.toBeInstanceOf(PeriodNotFoundError);
		expect(adjustmentsService.update).not.toHaveBeenCalled();
		expect(adjustmentsService.remove).not.toHaveBeenCalled();
	});
});
