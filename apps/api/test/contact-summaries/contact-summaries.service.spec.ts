import { Test } from "@nestjs/testing";
import { DataSource } from "typeorm";

import { AdjustmentsService } from "../../src/adjustments/adjustments.service";
import { ContactSummariesService } from "../../src/contact-summaries/contact-summaries.service";
import { ContactNotFoundError } from "../../src/contacts/contacts.errors";
import { ContactsService } from "../../src/contacts/contacts.service";
import { PeriodNotFoundError } from "../../src/periods/periods.errors";
import { PeriodsService } from "../../src/periods/periods.service";
import { SectionsService } from "../../src/sections/sections.service";
import { TransactionsService } from "../../src/transactions/transactions.service";

const USER_ID = "3f1c2a9e-6b1d-4c3e-9a7f-2d5e8b0c4a11";
const PERIOD = { id: "7a1d5c2e-0b3f-4e8a-9c64-1f2d3e4a5b6c" };
const ANA = { id: "ana", name: "Ana", deletedAt: null };
const JUAN = { id: "juan", name: "Juan", deletedAt: null };
const PRICI = { id: "prici", name: "Prici", deletedAt: null };
const SECTION = {
	id: "hogar",
	name: "Hogar",
	type: "expense",
	defaultContactId: PRICI.id
};
const ROW = {
	id: "arriendo",
	sectionId: SECTION.id,
	description: "Arriendo",
	amount: 1_000,
	myShare: 400,
	contactId: null,
	splitContactId: null,
	installment: null,
	items: []
};
const ADJUSTMENT = {
	id: "remanente",
	contactId: ANA.id,
	description: "Remanente",
	amount: 50,
	sortOrder: 0
};

describe("ContactSummariesService", () => {
	let service: ContactSummariesService;
	const manager = { id: "transaction-manager" };
	const dataSource = {
		transaction: jest.fn(
			(
				_isolation: string,
				work: (transactionManager: typeof manager) => Promise<unknown>
			) => work(manager)
		)
	};
	const periodsService = { findOne: jest.fn() };
	const contactsService = { findAll: jest.fn(), findOne: jest.fn() };
	const sectionsService = { findAllByPeriod: jest.fn() };
	const transactionsService = { findAllByPeriod: jest.fn() };
	const adjustmentsService = { findAllByPeriod: jest.fn() };

	beforeEach(async () => {
		jest.clearAllMocks();
		periodsService.findOne.mockResolvedValue(PERIOD);
		contactsService.findAll.mockResolvedValue([ANA, JUAN, PRICI]);
		contactsService.findOne.mockResolvedValue(PRICI);
		sectionsService.findAllByPeriod.mockResolvedValue([SECTION]);
		transactionsService.findAllByPeriod.mockResolvedValue([ROW]);
		adjustmentsService.findAllByPeriod.mockResolvedValue([ADJUSTMENT]);
		const moduleRef = await Test.createTestingModule({
			providers: [
				ContactSummariesService,
				{ provide: DataSource, useValue: dataSource },
				{ provide: PeriodsService, useValue: periodsService },
				{ provide: ContactsService, useValue: contactsService },
				{ provide: SectionsService, useValue: sectionsService },
				{ provide: TransactionsService, useValue: transactionsService },
				{ provide: AdjustmentsService, useValue: adjustmentsService }
			]
		}).compile();

		service = moduleRef.get(ContactSummariesService);
	});

	function expectMonthReadInOneSnapshot(): void {
		expect(dataSource.transaction).toHaveBeenCalledTimes(1);
		expect(dataSource.transaction).toHaveBeenCalledWith(
			"REPEATABLE READ",
			expect.any(Function)
		);
		expect(periodsService.findOne).toHaveBeenCalledWith(
			USER_ID,
			2026,
			12,
			manager
		);
		for (const { findAllByPeriod } of [
			sectionsService,
			transactionsService,
			adjustmentsService
		])
			expect(findAllByPeriod).toHaveBeenCalledWith(PERIOD.id, manager);
	}

	describe("findAll", () => {
		it("answers in their order the contacts with lines, reading everything in one snapshot", async () => {
			const summaries = await service.findAll(USER_ID, 2026, 12);

			expect(
				summaries.map(({ contact, total }) => [contact.id, total])
			).toEqual([
				[ANA.id, 50],
				[PRICI.id, 600]
			]);
			expect(contactsService.findAll).toHaveBeenCalledWith(
				USER_ID,
				"all",
				manager
			);
			expectMonthReadInOneSnapshot();
		});
	});

	describe("findOne", () => {
		it("summarizes the contact, reading everything in one snapshot", async () => {
			await expect(
				service.findOne(USER_ID, 2026, 12, PRICI.id)
			).resolves.toMatchObject({
				contact: PRICI,
				shared: { subtotal: 600 },
				total: 600
			});
			expect(contactsService.findOne).toHaveBeenCalledWith(
				USER_ID,
				PRICI.id,
				manager
			);
			expectMonthReadInOneSnapshot();
		});

		it("propagates ContactNotFoundError", async () => {
			contactsService.findOne.mockRejectedValue(
				new ContactNotFoundError(PRICI.id)
			);

			await expect(
				service.findOne(USER_ID, 2026, 12, PRICI.id)
			).rejects.toBeInstanceOf(ContactNotFoundError);
		});
	});

	it("propagates PeriodNotFoundError without reading the month", async () => {
		periodsService.findOne.mockRejectedValue(
			new PeriodNotFoundError(2026, 12)
		);

		await expect(service.findAll(USER_ID, 2026, 12)).rejects.toBeInstanceOf(
			PeriodNotFoundError
		);
		expect(sectionsService.findAllByPeriod).not.toHaveBeenCalled();
	});
});
