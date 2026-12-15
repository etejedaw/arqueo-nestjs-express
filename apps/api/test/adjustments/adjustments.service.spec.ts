import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";

import { AdjustmentNotFoundError } from "../../src/adjustments/adjustments.errors";
import { AdjustmentsService } from "../../src/adjustments/adjustments.service";
import { Adjustment } from "../../src/adjustments/entities/adjustment.entity";
import { ContactNotFoundError } from "../../src/contacts/contacts.errors";
import { ContactsService } from "../../src/contacts/contacts.service";
import { PeriodNotFoundError } from "../../src/periods/periods.errors";
import { PeriodsService } from "../../src/periods/periods.service";

const USER_ID = "3f1c2a9e-6b1d-4c3e-9a7f-2d5e8b0c4a11";
const PERIOD = { id: "7a1d5c2e-0b3f-4e8a-9c64-1f2d3e4a5b6c" };
const CONTACT_ID = "aa11bb22-cc33-4d44-8e55-ff6677889900";
const ADJUSTMENT_ID = "5d0c8f3e-7a21-4b6e-9f43-2c1d0e9b8a76";
const INPUT = {
	contactId: CONTACT_ID,
	description: "Remanente Crédito",
	amount: 90_000
};

function createManagerMock() {
	const manager = {
		transaction: jest.fn(),
		find: jest.fn(() => Promise.resolve<Adjustment[]>([])),
		findOne: jest.fn(() => Promise.resolve<Adjustment | null>(null)),
		maximum: jest.fn(() => Promise.resolve<number | null>(null)),
		create: jest.fn((entity: new () => object, data: object) =>
			Object.assign(new entity(), data)
		),
		merge: jest.fn((_entity: unknown, target: object, source: object) =>
			Object.assign(target, source)
		),
		save: jest.fn((entity: unknown) => Promise.resolve(entity))
	};
	manager.transaction.mockImplementation(
		(work: (transactionManager: typeof manager) => Promise<unknown>) =>
			work(manager)
	);

	return manager;
}

describe("AdjustmentsService", () => {
	let service: AdjustmentsService;
	let manager: ReturnType<typeof createManagerMock>;
	let remove: jest.Mock;
	let periodsService: { findOne: jest.Mock; findOneForShare: jest.Mock };
	let contactsService: { lockAssignable: jest.Mock };

	beforeEach(async () => {
		manager = createManagerMock();
		remove = jest.fn().mockResolvedValue({ affected: 1 });
		periodsService = {
			findOne: jest.fn().mockResolvedValue(PERIOD),
			findOneForShare: jest.fn().mockResolvedValue(PERIOD)
		};
		contactsService = {
			lockAssignable: jest.fn().mockResolvedValue({ id: CONTACT_ID })
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				AdjustmentsService,
				{
					provide: getRepositoryToken(Adjustment),
					useValue: { manager, delete: remove }
				},
				{ provide: PeriodsService, useValue: periodsService },
				{ provide: ContactsService, useValue: contactsService }
			]
		}).compile();

		service = moduleRef.get(AdjustmentsService);
	});

	describe("findAllByPeriod", () => {
		it("reads the adjustments of the month in order through the given manager", async () => {
			const otherManager = createManagerMock();

			await service.findAllByPeriod(PERIOD.id);
			await service.findAllByPeriod(PERIOD.id, otherManager as never);

			for (const { find } of [manager, otherManager])
				expect(find.mock.calls).toEqual([
					[
						Adjustment,
						{
							where: { periodId: PERIOD.id },
							order: {
								sortOrder: "ASC",
								createdAt: "ASC",
								id: "ASC"
							}
						}
					]
				]);
		});
	});

	describe("create", () => {
		it("locks the contact and then the month, and goes after the last one of the contact", async () => {
			manager.maximum.mockResolvedValue(4);

			await expect(
				service.create(USER_ID, 2026, 12, INPUT)
			).resolves.toMatchObject({
				...INPUT,
				periodId: PERIOD.id,
				sortOrder: 5
			});
			expect(contactsService.lockAssignable).toHaveBeenCalledWith(
				manager,
				USER_ID,
				CONTACT_ID
			);
			expect(periodsService.findOneForShare).toHaveBeenCalledWith(
				USER_ID,
				2026,
				12,
				manager
			);
			expect(
				contactsService.lockAssignable.mock.invocationCallOrder[0]
			).toBeLessThan(
				periodsService.findOneForShare.mock.invocationCallOrder[0]
			);
			expect(manager.maximum).toHaveBeenCalledWith(
				Adjustment,
				"sortOrder",
				{ periodId: PERIOD.id, contactId: CONTACT_ID }
			);
		});

		it("starts at zero for a contact without adjustments", async () => {
			await expect(
				service.create(USER_ID, 2026, 12, INPUT)
			).resolves.toMatchObject({ sortOrder: 0 });
		});

		it("keeps the given order without reading the last one", async () => {
			await expect(
				service.create(USER_ID, 2026, 12, { ...INPUT, sortOrder: 2 })
			).resolves.toMatchObject({ sortOrder: 2 });
			expect(manager.maximum).not.toHaveBeenCalled();
		});

		it("rejects a missing month before opening a transaction", async () => {
			periodsService.findOne.mockRejectedValue(
				new PeriodNotFoundError(2026, 12)
			);

			await expect(
				service.create(USER_ID, 2026, 12, INPUT)
			).rejects.toBeInstanceOf(PeriodNotFoundError);
			expect(manager.transaction).not.toHaveBeenCalled();
		});

		it("saves nothing when the contact cannot be assigned", async () => {
			contactsService.lockAssignable.mockRejectedValue(
				new ContactNotFoundError(CONTACT_ID)
			);

			await expect(
				service.create(USER_ID, 2026, 12, INPUT)
			).rejects.toBeInstanceOf(ContactNotFoundError);
			expect(manager.save).not.toHaveBeenCalled();
		});
	});

	describe("update", () => {
		it("locks the adjustment of the month and changes it without checking its contact", async () => {
			const adjustment = Object.assign(new Adjustment(), {
				id: ADJUSTMENT_ID,
				...INPUT
			});
			manager.findOne.mockResolvedValue(adjustment);

			await expect(
				service.update(PERIOD.id, ADJUSTMENT_ID, { amount: -5 })
			).resolves.toMatchObject({ ...INPUT, amount: -5 });
			expect(manager.findOne).toHaveBeenCalledWith(Adjustment, {
				where: { id: ADJUSTMENT_ID, periodId: PERIOD.id },
				lock: { mode: "pessimistic_write" }
			});
			expect(contactsService.lockAssignable).not.toHaveBeenCalled();
		});

		it("throws AdjustmentNotFoundError without saving", async () => {
			await expect(
				service.update(PERIOD.id, ADJUSTMENT_ID, { amount: 1 })
			).rejects.toBeInstanceOf(AdjustmentNotFoundError);
			expect(manager.save).not.toHaveBeenCalled();
		});
	});

	describe("remove", () => {
		it("deletes the adjustment of the month", async () => {
			await service.remove(PERIOD.id, ADJUSTMENT_ID);

			expect(remove).toHaveBeenCalledWith({
				id: ADJUSTMENT_ID,
				periodId: PERIOD.id
			});
		});

		it("throws AdjustmentNotFoundError when nothing was deleted", async () => {
			remove.mockResolvedValue({ affected: 0 });

			await expect(
				service.remove(PERIOD.id, ADJUSTMENT_ID)
			).rejects.toBeInstanceOf(AdjustmentNotFoundError);
		});
	});
});
