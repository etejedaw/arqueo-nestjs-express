import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";

import { ContactNotFoundError } from "../../src/contacts/contacts.errors";
import { ContactsService } from "../../src/contacts/contacts.service";
import { PeriodsService } from "../../src/periods/periods.service";
import { Section } from "../../src/sections/entities/section.entity";
import {
	InvalidShareError,
	SectionCodeAlreadyInUseError,
	SectionNotEmptyError,
	SectionNotFoundError
} from "../../src/sections/sections.errors";
import { SectionsService } from "../../src/sections/sections.service";

const USER_ID = "3f1c2a9e-6b1d-4c3e-9a7f-2d5e8b0c4a11";
const PERIOD_ID = "7a1d5c2e-0b3f-4e8a-9c64-1f2d3e4a5b6c";
const OTHER_PERIOD_ID = "9b2e6d3f-1c40-4f9b-8d75-2a3e4f5b6c7d";
const CONTACT_ID = "aa11bb22-cc33-4d44-8e55-ff6677889900";
const OTHER_CONTACT_ID = "bb22cc33-dd44-4e55-8f66-778899001122";
const SECTION_ID = "c4d5e6f7-a8b9-4c0d-8e1f-2a3b4c5d6e7f";
const YEAR = 2026;
const MONTH = 9;
const TIMESTAMP = new Date("2026-09-01T12:00:00.000Z");

function buildSection(overrides: Partial<Section> = {}): Section {
	return Object.assign(new Section(), {
		id: SECTION_ID,
		periodId: PERIOD_ID,
		code: "egresos-hogar",
		name: "Egresos Hogar",
		description: null,
		type: "expense",
		sortOrder: 0,
		countsInTotal: true,
		recurringByDefault: false,
		shareType: "percent",
		shareValue: 100,
		createdAt: TIMESTAMP,
		updatedAt: TIMESTAMP,
		...overrides
	});
}

function createQueryBuilderMock(result: Section[]) {
	const builder = {
		select: jest.fn().mockReturnThis(),
		innerJoin: jest.fn().mockReturnThis(),
		where: jest.fn().mockReturnThis(),
		orderBy: jest.fn().mockReturnThis(),
		addOrderBy: jest.fn().mockReturnThis(),
		getMany: jest.fn().mockResolvedValue(result)
	};

	return builder;
}

interface InsertBuilderMock {
	insert: jest.Mock<InsertBuilderMock>;
	into: jest.Mock<InsertBuilderMock>;
	values: jest.Mock<InsertBuilderMock>;
	orIgnore: jest.Mock<InsertBuilderMock>;
	execute: jest.Mock<Promise<{ raw: unknown[] }>>;
}

function createInsertBuilderMock(): InsertBuilderMock {
	const builder: InsertBuilderMock = {
		insert: jest.fn(() => builder),
		into: jest.fn(() => builder),
		values: jest.fn(() => builder),
		orIgnore: jest.fn(() => builder),
		execute: jest.fn(() => Promise.resolve({ raw: [{ id: SECTION_ID }] }))
	};

	return builder;
}

function createRepositoryMock() {
	const insertBuilder = createInsertBuilderMock();
	const repository = {
		insertBuilder,
		find: jest.fn(),
		findOne: jest.fn(),
		maximum: jest.fn().mockResolvedValue(null),
		create: jest.fn((data: Partial<Section>) =>
			Object.assign(new Section(), data)
		),
		merge: jest.fn((entity: Section, data: Partial<Section>) =>
			Object.assign(entity, data)
		),
		save: jest.fn((entity: unknown) => Promise.resolve(entity)),
		remove: jest.fn().mockResolvedValue(undefined),
		createQueryBuilder: jest.fn()
	};
	const manager = {
		transaction: jest.fn(),
		exists: jest.fn(),
		maximum: jest.fn(
			(_entity: unknown, _column: string, _where: unknown) =>
				repository.maximum() as unknown
		),
		find: jest.fn(
			(_entity: unknown, options: unknown) =>
				repository.find(options) as unknown
		),
		findOne: jest.fn(
			(_entity: unknown, options: unknown) =>
				repository.findOne(options) as unknown
		),
		create: jest.fn((_entity: unknown, data: Partial<Section>) =>
			repository.create(data)
		),
		remove: jest.fn(
			(entity: Section) => repository.remove(entity) as unknown
		),
		getRepository: jest.fn(() => repository),
		save: jest.fn((entity: unknown) => repository.save(entity)),
		createQueryBuilder: jest.fn((entity?: unknown) =>
			entity
				? (repository.createQueryBuilder() as unknown)
				: insertBuilder
		)
	};
	manager.transaction.mockImplementation(
		(work: (transactionManager: typeof manager) => Promise<unknown>) =>
			work(manager)
	);

	return { ...repository, manager };
}

describe("SectionsService", () => {
	let service: SectionsService;
	let repository: ReturnType<typeof createRepositoryMock>;
	let periodsService: { findOneForShare: jest.Mock };
	let contactsService: {
		findActiveForShare: jest.Mock;
		lockAssignable: jest.Mock;
	};

	beforeEach(async () => {
		repository = createRepositoryMock();
		periodsService = {
			findOneForShare: jest.fn().mockResolvedValue({ id: PERIOD_ID })
		};

		contactsService = {
			findActiveForShare: jest.fn().mockResolvedValue([]),
			lockAssignable: jest.fn().mockResolvedValue({ id: CONTACT_ID })
		};

		const moduleRef = await Test.createTestingModule({
			providers: [
				SectionsService,
				{ provide: getRepositoryToken(Section), useValue: repository },
				{ provide: PeriodsService, useValue: periodsService },
				{ provide: ContactsService, useValue: contactsService }
			]
		}).compile();

		service = moduleRef.get(SectionsService);
	});

	function givenPeriodCodes(...codes: string[]): void {
		repository.find.mockResolvedValue(
			codes.map(code => buildSection({ code }))
		);
	}

	function givenUserCodes(...codes: string[]): void {
		repository.createQueryBuilder.mockReturnValue(
			createQueryBuilderMock(codes.map(code => buildSection({ code })))
		);
	}

	const input = { name: "Egresos Hogar", type: "expense" } as const;

	describe("findAllByPeriod", () => {
		it("orders by sort order, creation date and id", async () => {
			const sections = [buildSection()];
			repository.find.mockResolvedValue(sections);

			await expect(service.findAllByPeriod(PERIOD_ID)).resolves.toBe(
				sections
			);
			expect(repository.find).toHaveBeenCalledWith({
				where: { periodId: PERIOD_ID },
				order: { sortOrder: "ASC", createdAt: "ASC", id: "ASC" }
			});
		});

		it("reads with the default manager of the repository", async () => {
			repository.find.mockResolvedValue([]);

			await service.findAllByPeriod(PERIOD_ID);

			expect(repository.manager.find).toHaveBeenCalledWith(Section, {
				where: { periodId: PERIOD_ID },
				order: { sortOrder: "ASC", createdAt: "ASC", id: "ASC" }
			});
		});

		it("reads through the given manager", async () => {
			const sections = [buildSection()];
			const manager = { find: jest.fn().mockResolvedValue(sections) };

			await expect(
				service.findAllByPeriod(PERIOD_ID, manager as never)
			).resolves.toBe(sections);
			expect(manager.find).toHaveBeenCalledWith(Section, {
				where: { periodId: PERIOD_ID },
				order: { sortOrder: "ASC", createdAt: "ASC", id: "ASC" }
			});
			expect(repository.find).not.toHaveBeenCalled();
			expect(repository.manager.find).not.toHaveBeenCalled();
		});
	});

	describe("findOne", () => {
		it("returns the section of that period", async () => {
			const section = buildSection();
			repository.findOne.mockResolvedValue(section);

			await expect(service.findOne(PERIOD_ID, SECTION_ID)).resolves.toBe(
				section
			);
			expect(repository.findOne).toHaveBeenCalledWith({
				where: { id: SECTION_ID, periodId: PERIOD_ID }
			});
		});

		it("throws SectionNotFoundError when it does not exist", async () => {
			repository.findOne.mockResolvedValue(null);

			await expect(
				service.findOne(PERIOD_ID, SECTION_ID)
			).rejects.toBeInstanceOf(SectionNotFoundError);
		});
	});

	describe("create", () => {
		it("locks the month for share in the same transaction that inserts the section", async () => {
			givenPeriodCodes();

			await service.create(USER_ID, YEAR, MONTH, input);

			expect(repository.manager.transaction).toHaveBeenCalledTimes(1);
			expect(periodsService.findOneForShare).toHaveBeenCalledWith(
				USER_ID,
				YEAR,
				MONTH,
				repository.manager
			);
		});

		it("inserts nothing when the month does not exist", async () => {
			const notFound = new Error("month not found");
			periodsService.findOneForShare.mockRejectedValue(notFound);

			await expect(
				service.create(USER_ID, YEAR, MONTH, input)
			).rejects.toBe(notFound);
			expect(repository.insertBuilder.execute).not.toHaveBeenCalled();
		});

		it("puts a section without sort order after the last one of the month", async () => {
			givenPeriodCodes();
			repository.maximum.mockResolvedValue(4);

			const section = await service.create(USER_ID, YEAR, MONTH, input);

			expect(section.sortOrder).toBe(5);
			expect(repository.manager.maximum).toHaveBeenCalledWith(
				Section,
				"sortOrder",
				{ periodId: PERIOD_ID }
			);
		});

		it("starts at zero in a month without sections", async () => {
			givenPeriodCodes();

			const section = await service.create(USER_ID, YEAR, MONTH, input);

			expect(section.sortOrder).toBe(0);
		});

		it("keeps the given sort order without reading the last one", async () => {
			givenPeriodCodes();

			const section = await service.create(USER_ID, YEAR, MONTH, {
				...input,
				sortOrder: 0
			});

			expect(section.sortOrder).toBe(0);
			expect(repository.manager.maximum).not.toHaveBeenCalled();
		});

		it("uses the given code as is", async () => {
			givenPeriodCodes("otro");

			const section = await service.create(USER_ID, YEAR, MONTH, {
				...input,
				code: "mi-codigo"
			});

			expect(section.code).toBe("mi-codigo");
			expect(section.periodId).toBe(PERIOD_ID);
		});

		it("throws SectionCodeAlreadyInUseError when the given code exists in the period", async () => {
			givenPeriodCodes("mi-codigo");

			await expect(
				service.create(USER_ID, YEAR, MONTH, {
					...input,
					code: "mi-codigo"
				})
			).rejects.toBeInstanceOf(SectionCodeAlreadyInUseError);
			expect(repository.insertBuilder.execute).not.toHaveBeenCalled();
		});

		it("inserts the section ignoring a duplicate code", async () => {
			givenPeriodCodes();

			const section = await service.create(USER_ID, YEAR, MONTH, input);

			expect(repository.insertBuilder.into).toHaveBeenCalledWith(Section);
			expect(repository.insertBuilder.values).toHaveBeenCalledWith(
				section
			);
			expect(repository.insertBuilder.orIgnore).toHaveBeenCalled();
		});

		it("throws SectionCodeAlreadyInUseError when another request takes the given code first", async () => {
			givenPeriodCodes();
			repository.insertBuilder.execute.mockResolvedValue({ raw: [] });

			await expect(
				service.create(USER_ID, YEAR, MONTH, {
					...input,
					code: "mi-codigo"
				})
			).rejects.toBeInstanceOf(SectionCodeAlreadyInUseError);
			expect(repository.insertBuilder.execute).toHaveBeenCalledTimes(1);
		});

		it("retries with the next free code when another request takes the derived one first", async () => {
			repository.find
				.mockResolvedValueOnce([])
				.mockResolvedValueOnce([
					buildSection({ code: "egresos-hogar" })
				]);
			repository.insertBuilder.execute
				.mockResolvedValueOnce({ raw: [] })
				.mockResolvedValueOnce({ raw: [{ id: SECTION_ID }] });

			const section = await service.create(USER_ID, YEAR, MONTH, input);

			expect(section.code).toBe("egresos-hogar-2");
			expect(repository.insertBuilder.execute).toHaveBeenCalledTimes(2);
		});

		it("gives up after five attempts when every derived code is taken first", async () => {
			givenPeriodCodes();
			repository.insertBuilder.execute.mockResolvedValue({ raw: [] });

			await expect(
				service.create(USER_ID, YEAR, MONTH, input)
			).rejects.toBeInstanceOf(SectionCodeAlreadyInUseError);
			expect(repository.insertBuilder.execute).toHaveBeenCalledTimes(5);
		});

		it("derives the code from the name when connecting", async () => {
			givenPeriodCodes("otro");

			const section = await service.create(USER_ID, YEAR, MONTH, input);

			expect(section.code).toBe("egresos-hogar");
			expect(repository.createQueryBuilder).not.toHaveBeenCalled();
		});

		it("suffixes the code when the period already has it and connect is true", async () => {
			givenPeriodCodes("egresos-hogar");

			const section = await service.create(USER_ID, YEAR, MONTH, {
				...input,
				connect: true
			});

			expect(section.code).toBe("egresos-hogar-2");
		});

		it("checks the codes of every month of the user when connect is false", async () => {
			givenUserCodes("egresos-hogar", "egresos-hogar-2");

			const section = await service.create(USER_ID, YEAR, MONTH, {
				...input,
				connect: false
			});

			expect(section.code).toBe("egresos-hogar-3");
			expect(repository.find).not.toHaveBeenCalled();
		});

		it("does not persist the connect flag and applies defaults", async () => {
			givenUserCodes();

			const section = await service.create(USER_ID, YEAR, MONTH, {
				...input,
				connect: false
			});

			expect(section).not.toHaveProperty("connect");
			expect(section.description).toBeNull();
		});

		it("rejects a percent share above 100", async () => {
			await expect(
				service.create(USER_ID, YEAR, MONTH, {
					...input,
					shareType: "percent",
					shareValue: 101
				})
			).rejects.toBeInstanceOf(InvalidShareError);
		});

		it("rejects a share value above 100 when the type defaults to percent", async () => {
			await expect(
				service.create(USER_ID, YEAR, MONTH, {
					...input,
					shareValue: 150
				})
			).rejects.toBeInstanceOf(InvalidShareError);
		});

		it("accepts a fixed share above 100", async () => {
			givenPeriodCodes();

			const section = await service.create(USER_ID, YEAR, MONTH, {
				...input,
				shareType: "fixed",
				shareValue: 250000
			});

			expect(section.shareValue).toBe(250000);
		});
	});

	describe("update", () => {
		it("does not change the code when renaming", async () => {
			repository.findOne.mockResolvedValue(buildSection());

			const section = await service.update(
				USER_ID,
				PERIOD_ID,
				SECTION_ID,
				{
					name: "Gastos del hogar"
				}
			);

			expect(section.name).toBe("Gastos del hogar");
			expect(section.code).toBe("egresos-hogar");
			expect(section.periodId).toBe(PERIOD_ID);
		});

		it("validates the share against the final result", async () => {
			repository.findOne.mockResolvedValue(
				buildSection({ shareType: "fixed", shareValue: 250000 })
			);

			await expect(
				service.update(USER_ID, PERIOD_ID, SECTION_ID, {
					shareType: "percent"
				})
			).rejects.toBeInstanceOf(InvalidShareError);
			expect(repository.save).not.toHaveBeenCalled();
		});

		it("throws SectionNotFoundError when the section does not exist", async () => {
			repository.findOne.mockResolvedValue(null);

			await expect(
				service.update(USER_ID, PERIOD_ID, SECTION_ID, { name: "Otro" })
			).rejects.toBeInstanceOf(SectionNotFoundError);
		});
	});

	describe("default contact", () => {
		it("locks the contact when the section takes a new one", async () => {
			repository.findOne.mockResolvedValue(buildSection());

			const section = await service.update(
				USER_ID,
				PERIOD_ID,
				SECTION_ID,
				{ defaultContactId: CONTACT_ID }
			);

			expect(section.defaultContactId).toBe(CONTACT_ID);
			expect(contactsService.lockAssignable).toHaveBeenCalledWith(
				repository.manager,
				USER_ID,
				CONTACT_ID
			);
		});

		it.each([CONTACT_ID, null, undefined])(
			"does not check the contact when it receives %p and already had it",
			async defaultContactId => {
				repository.findOne.mockResolvedValue(
					buildSection({ defaultContactId: CONTACT_ID })
				);

				await service.update(USER_ID, PERIOD_ID, SECTION_ID, {
					defaultContactId
				});

				expect(contactsService.lockAssignable).not.toHaveBeenCalled();
				expect(repository.save).toHaveBeenCalledTimes(1);
			}
		);

		it("saves nothing when the contact cannot be assigned", async () => {
			repository.findOne.mockResolvedValue(buildSection());
			contactsService.lockAssignable.mockRejectedValue(
				new ContactNotFoundError(CONTACT_ID)
			);

			await expect(
				service.update(USER_ID, PERIOD_ID, SECTION_ID, {
					defaultContactId: CONTACT_ID
				})
			).rejects.toBeInstanceOf(ContactNotFoundError);
			expect(repository.save).not.toHaveBeenCalled();
		});
	});

	describe("remove", () => {
		it("locks the section for update before checking its rows", async () => {
			repository.findOne.mockResolvedValue(buildSection());
			repository.manager.exists.mockResolvedValue(false);

			await service.remove(PERIOD_ID, SECTION_ID);

			expect(repository.manager.transaction).toHaveBeenCalledTimes(1);
			expect(repository.findOne).toHaveBeenCalledWith({
				where: { id: SECTION_ID, periodId: PERIOD_ID },
				lock: { mode: "pessimistic_write" }
			});
		});

		it("removes a section without rows", async () => {
			const section = buildSection();
			repository.findOne.mockResolvedValue(section);
			repository.manager.exists.mockResolvedValue(false);

			await service.remove(PERIOD_ID, SECTION_ID);

			expect(repository.manager.exists).toHaveBeenCalledWith(
				"Transaction",
				{ where: { sectionId: SECTION_ID } }
			);
			expect(repository.remove).toHaveBeenCalledWith(section);
		});

		it("throws SectionNotEmptyError when the section has rows", async () => {
			repository.findOne.mockResolvedValue(buildSection());
			repository.manager.exists.mockResolvedValue(true);

			await expect(
				service.remove(PERIOD_ID, SECTION_ID)
			).rejects.toBeInstanceOf(SectionNotEmptyError);
			expect(repository.remove).not.toHaveBeenCalled();
		});

		it("throws SectionNotFoundError when the section does not exist", async () => {
			repository.findOne.mockResolvedValue(null);

			await expect(
				service.remove(PERIOD_ID, SECTION_ID)
			).rejects.toBeInstanceOf(SectionNotFoundError);
		});
	});

	describe("copyToPeriod", () => {
		const source = buildSection({
			description: "Cuentas",
			sortOrder: 3,
			countsInTotal: false,
			recurringByDefault: true,
			shareType: "fixed",
			shareValue: 5000
		});

		it("copies the sections without their rows", async () => {
			repository.find.mockResolvedValue([source]);

			await service.copyToPeriod(
				USER_ID,
				PERIOD_ID,
				OTHER_PERIOD_ID,
				repository.manager as never
			);

			expect(repository.find).toHaveBeenCalledWith({
				where: { periodId: PERIOD_ID },
				order: { sortOrder: "ASC", createdAt: "ASC", id: "ASC" }
			});
			expect(repository.save).toHaveBeenCalledWith([
				expect.objectContaining({
					periodId: OTHER_PERIOD_ID,
					code: "egresos-hogar",
					name: "Egresos Hogar",
					description: "Cuentas",
					type: "expense",
					sortOrder: 0,
					countsInTotal: false,
					recurringByDefault: true,
					shareType: "fixed",
					shareValue: 5000,
					defaultContactId: null
				})
			]);
			const [[copies]] = repository.save.mock.calls as [[Section[]]];
			expect(copies[0].id).toBeUndefined();
		});

		it("numbers the copies from zero in the order of the source", async () => {
			repository.find.mockResolvedValue([
				buildSection({ code: "ingresos", sortOrder: 0 }),
				buildSection({ code: "hogar", sortOrder: 0 }),
				buildSection({ code: "ahorro", sortOrder: 9 })
			]);

			await service.copyToPeriod(
				USER_ID,
				PERIOD_ID,
				OTHER_PERIOD_ID,
				repository.manager as never
			);

			const [[copies]] = repository.save.mock.calls as [[Section[]]];
			expect(
				copies.map(({ code, sortOrder }) => [code, sortOrder])
			).toEqual([
				["ingresos", 0],
				["hogar", 1],
				["ahorro", 2]
			]);
		});

		it("keeps the default contact only while it is active", async () => {
			repository.find.mockResolvedValue([
				buildSection({ defaultContactId: CONTACT_ID }),
				buildSection({ defaultContactId: OTHER_CONTACT_ID })
			]);
			contactsService.findActiveForShare.mockResolvedValue([
				{ id: CONTACT_ID }
			]);

			await service.copyToPeriod(
				USER_ID,
				PERIOD_ID,
				OTHER_PERIOD_ID,
				repository.manager as never
			);

			expect(contactsService.findActiveForShare).toHaveBeenCalledWith(
				repository.manager,
				USER_ID,
				[CONTACT_ID, OTHER_CONTACT_ID]
			);
			const [[copies]] = repository.save.mock.calls as [[Section[]]];
			expect(
				copies.map(({ defaultContactId }) => defaultContactId)
			).toEqual([CONTACT_ID, null]);
		});

		it("uses the repository of the given manager", async () => {
			const managerRepository = createRepositoryMock();
			managerRepository.find.mockResolvedValue([source]);
			const manager = {
				getRepository: jest.fn().mockReturnValue(managerRepository)
			};

			await service.copyToPeriod(
				USER_ID,
				PERIOD_ID,
				OTHER_PERIOD_ID,
				manager as never
			);

			expect(manager.getRepository).toHaveBeenCalledWith(Section);
			expect(managerRepository.save).toHaveBeenCalledTimes(1);
			expect(repository.find).not.toHaveBeenCalled();
			expect(repository.save).not.toHaveBeenCalled();
		});
	});

	describe("findCodes", () => {
		it("returns each code once with the name of its most recent month", async () => {
			const builder = createQueryBuilderMock([
				buildSection({ code: "ahorro", name: "Ahorro" }),
				buildSection({ code: "creditos", name: "Créditos" }),
				buildSection({ code: "creditos", name: "Credito viejo" })
			]);
			repository.createQueryBuilder.mockReturnValue(builder);

			await expect(service.findCodes(USER_ID)).resolves.toEqual([
				{ code: "ahorro", name: "Ahorro" },
				{ code: "creditos", name: "Créditos" }
			]);
			expect(builder.innerJoin).toHaveBeenCalledWith(
				"Period",
				"period",
				"period.id = section.periodId"
			);
			expect(builder.where).toHaveBeenCalledWith(
				"period.userId = :userId",
				{ userId: USER_ID }
			);
			expect(builder.orderBy).toHaveBeenCalledWith("section.code", "ASC");
			expect(builder.addOrderBy).toHaveBeenNthCalledWith(
				1,
				"period.year",
				"DESC"
			);
			expect(builder.addOrderBy).toHaveBeenNthCalledWith(
				2,
				"period.month",
				"DESC"
			);
		});
	});
});
