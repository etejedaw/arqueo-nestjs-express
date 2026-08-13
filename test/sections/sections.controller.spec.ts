import { Test } from "@nestjs/testing";

import { JwtAuthGuard } from "../../src/auth/guards/jwt-auth.guard";
import { PermissionsGuard } from "../../src/auth/guards/permissions.guard";
import type { AuthUser } from "../../src/auth/interfaces/auth-user.interface";
import { PeriodNotFoundError } from "../../src/periods/periods.errors";
import { PeriodsService } from "../../src/periods/periods.service";
import { CreateSectionDto } from "../../src/sections/dto/create-section.dto";
import { UpdateSectionDto } from "../../src/sections/dto/update-section.dto";
import { SectionsController } from "../../src/sections/sections.controller";
import { SectionsService } from "../../src/sections/sections.service";

jest.mock("../../src/sections/dto/update-section.dto", () => ({
	UpdateSectionDto: jest.fn()
}));

const USER = { id: "3f1c2a9e-6b1d-4c3e-9a7f-2d5e8b0c4a11" } as AuthUser;
const PERIOD = { id: "8a2d5c10-1f4b-4e7a-b6c3-9d0e2f1a7b55" };
const SECTION_ID = "c4e1a7d2-52b8-4f0c-8a39-6e7d1b2f9c03";

describe("SectionsController", () => {
	let controller: SectionsController;
	let periodsService: { findOne: jest.Mock };
	let sectionsService: {
		findAllByPeriod: jest.Mock;
		create: jest.Mock;
		update: jest.Mock;
		remove: jest.Mock;
		findCodes: jest.Mock;
	};

	beforeEach(async () => {
		periodsService = { findOne: jest.fn().mockResolvedValue(PERIOD) };
		sectionsService = {
			findAllByPeriod: jest.fn().mockResolvedValue([]),
			create: jest.fn().mockResolvedValue({ id: SECTION_ID }),
			update: jest.fn().mockResolvedValue({ id: SECTION_ID }),
			remove: jest.fn().mockResolvedValue(undefined),
			findCodes: jest.fn().mockResolvedValue([])
		};

		const moduleRef = await Test.createTestingModule({
			controllers: [SectionsController],
			providers: [
				{ provide: PeriodsService, useValue: periodsService },
				{ provide: SectionsService, useValue: sectionsService }
			]
		})
			.overrideGuard(JwtAuthGuard)
			.useValue({ canActivate: () => true })
			.overrideGuard(PermissionsGuard)
			.useValue({ canActivate: () => true })
			.compile();

		controller = moduleRef.get(SectionsController);
	});

	it("lists the sections of the user's period", async () => {
		await controller.findAll(USER, 2026, 6);

		expect(periodsService.findOne).toHaveBeenCalledWith(USER.id, 2026, 6);
		expect(sectionsService.findAllByPeriod).toHaveBeenCalledWith(PERIOD.id);
	});

	it("creates a section in the user's period", async () => {
		const dto = { name: "Hogar", type: "expense" } as CreateSectionDto;

		await controller.create(USER, 2026, 6, dto);

		expect(periodsService.findOne).toHaveBeenCalledWith(USER.id, 2026, 6);
		expect(sectionsService.create).toHaveBeenCalledWith(
			USER.id,
			PERIOD.id,
			dto
		);
	});

	it("updates a section of the user's period", async () => {
		const dto = { name: "Casa" } as UpdateSectionDto;

		await controller.update(USER, 2026, 6, SECTION_ID, dto);

		expect(periodsService.findOne).toHaveBeenCalledWith(USER.id, 2026, 6);
		expect(sectionsService.update).toHaveBeenCalledWith(
			PERIOD.id,
			SECTION_ID,
			dto
		);
	});

	it("removes a section of the user's period", async () => {
		await controller.remove(USER, 2026, 6, SECTION_ID);

		expect(periodsService.findOne).toHaveBeenCalledWith(USER.id, 2026, 6);
		expect(sectionsService.remove).toHaveBeenCalledWith(
			PERIOD.id,
			SECTION_ID
		);
	});

	it("propagates PeriodNotFoundError without calling the sections service", async () => {
		periodsService.findOne.mockRejectedValue(
			new PeriodNotFoundError(2026, 6)
		);
		const dto = { name: "Hogar", type: "expense" } as CreateSectionDto;

		await expect(controller.findAll(USER, 2026, 6)).rejects.toBeInstanceOf(
			PeriodNotFoundError
		);
		await expect(
			controller.create(USER, 2026, 6, dto)
		).rejects.toBeInstanceOf(PeriodNotFoundError);
		await expect(
			controller.update(USER, 2026, 6, SECTION_ID, {})
		).rejects.toBeInstanceOf(PeriodNotFoundError);
		await expect(
			controller.remove(USER, 2026, 6, SECTION_ID)
		).rejects.toBeInstanceOf(PeriodNotFoundError);
		expect(sectionsService.findAllByPeriod).not.toHaveBeenCalled();
		expect(sectionsService.create).not.toHaveBeenCalled();
		expect(sectionsService.update).not.toHaveBeenCalled();
		expect(sectionsService.remove).not.toHaveBeenCalled();
	});

	it("lists the section codes with the user's id", async () => {
		await controller.findCodes(USER);

		expect(sectionsService.findCodes).toHaveBeenCalledWith(USER.id);
		expect(periodsService.findOne).not.toHaveBeenCalled();
	});
});
