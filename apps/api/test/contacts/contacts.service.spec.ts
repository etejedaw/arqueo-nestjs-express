import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { In } from "typeorm";

import { ContactNotFoundError } from "../../src/contacts/contacts.errors";
import { ContactsService } from "../../src/contacts/contacts.service";
import { Contact } from "../../src/contacts/entities/contact.entity";

const USER_ID = "3f1c2a9e-6b1d-4c3e-9a7f-2d5e8b0c4a11";
const CONTACT_ID = "aa11bb22-cc33-4d44-8e55-ff6677889900";
const OTHER_ID = "bb22cc33-dd44-4e55-8f66-778899001122";
const TIMESTAMP = new Date("2026-12-01T12:00:00.000Z");
const WRITE_LOCK = { mode: "pessimistic_write" };

function buildContact(overrides: Partial<Contact> = {}): Contact {
	return Object.assign(new Contact(), {
		id: CONTACT_ID,
		ownerUserId: USER_ID,
		name: "Prici",
		email: null,
		createdAt: TIMESTAMP,
		updatedAt: TIMESTAMP,
		deletedAt: null,
		...overrides
	});
}

function createManagerMock() {
	const manager = {
		transaction: jest.fn(),
		find: jest.fn(() => Promise.resolve<Contact[]>([])),
		findOne: jest.fn(() => Promise.resolve<Contact | null>(null)),
		merge: jest.fn((_entity: unknown, target: object, source: object) =>
			Object.assign(target, source)
		),
		save: jest.fn((entity: unknown) => Promise.resolve(entity)),
		softDelete: jest.fn(() => Promise.resolve()),
		restore: jest.fn(() => Promise.resolve())
	};
	manager.transaction.mockImplementation(
		(work: (transactionManager: typeof manager) => Promise<unknown>) =>
			work(manager)
	);

	return manager;
}

describe("ContactsService", () => {
	let service: ContactsService;
	let manager: ReturnType<typeof createManagerMock>;
	let repository: { create: jest.Mock; save: jest.Mock };

	beforeEach(async () => {
		manager = createManagerMock();
		repository = {
			create: jest.fn((data: Partial<Contact>) =>
				Object.assign(new Contact(), data)
			),
			save: jest.fn((entity: unknown) => Promise.resolve(entity))
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				ContactsService,
				{
					provide: getRepositoryToken(Contact),
					useValue: { ...repository, manager }
				}
			]
		}).compile();

		service = moduleRef.get(ContactsService);
	});

	describe("findAll", () => {
		it.each([
			[undefined, false],
			["active", false],
			["all", true]
		] as const)(
			"with the scope %p reads the deactivated contacts: %p",
			async (scope, withDeleted) => {
				await service.findAll(USER_ID, scope);

				expect(manager.find).toHaveBeenCalledWith(Contact, {
					where: { ownerUserId: USER_ID },
					withDeleted
				});
			}
		);

		it("sorts them by name", async () => {
			const zoe = buildContact({ name: "zoe" });
			const alvaro = buildContact({ id: OTHER_ID, name: "Álvaro" });
			manager.find.mockResolvedValue([zoe, alvaro]);

			await expect(service.findAll(USER_ID)).resolves.toEqual([
				alvaro,
				zoe
			]);
		});

		it("reads through the given manager", async () => {
			const otherManager = createManagerMock();

			await service.findAll(USER_ID, "all", otherManager as never);

			expect(otherManager.find).toHaveBeenCalledTimes(1);
			expect(manager.find).not.toHaveBeenCalled();
		});
	});

	describe("findOne", () => {
		it("finds a contact of the user, also deactivated", async () => {
			const contact = buildContact({ deletedAt: TIMESTAMP });
			manager.findOne.mockResolvedValue(contact);

			await expect(service.findOne(USER_ID, CONTACT_ID)).resolves.toBe(
				contact
			);
			expect(manager.findOne).toHaveBeenCalledWith(Contact, {
				where: { id: CONTACT_ID, ownerUserId: USER_ID },
				withDeleted: true
			});
		});

		it("throws ContactNotFoundError when it does not exist", async () => {
			await expect(
				service.findOne(USER_ID, CONTACT_ID)
			).rejects.toBeInstanceOf(ContactNotFoundError);
		});
	});

	describe("create", () => {
		it("saves the contact for its owner", async () => {
			const contact = await service.create(USER_ID, { name: "Prici" });

			expect(contact).toMatchObject({
				name: "Prici",
				ownerUserId: USER_ID
			});
			expect(repository.save).toHaveBeenCalledWith(contact);
		});
	});

	describe("update", () => {
		it("locks the active contact and renames it", async () => {
			const contact = buildContact();
			manager.findOne.mockResolvedValue(contact);

			await expect(
				service.update(USER_ID, CONTACT_ID, { name: "Priscila" })
			).resolves.toMatchObject({ name: "Priscila" });
			expect(manager.findOne).toHaveBeenCalledWith(Contact, {
				where: { id: CONTACT_ID, ownerUserId: USER_ID },
				withDeleted: false,
				lock: WRITE_LOCK
			});
			expect(manager.save).toHaveBeenCalledWith(contact);
		});

		it("throws ContactNotFoundError without saving", async () => {
			await expect(
				service.update(USER_ID, CONTACT_ID, { name: "Priscila" })
			).rejects.toBeInstanceOf(ContactNotFoundError);
			expect(manager.save).not.toHaveBeenCalled();
		});
	});

	describe.each([
		["deactivate", "softDelete", null, TIMESTAMP],
		["reactivate", "restore", TIMESTAMP, null]
	] as const)("%s", (action, write, pending, done) => {
		it("locks the contact, also deactivated, and changes it", async () => {
			manager.findOne.mockResolvedValue(
				buildContact({ deletedAt: pending })
			);

			await service[action](USER_ID, CONTACT_ID);

			expect(manager.findOne).toHaveBeenCalledWith(Contact, {
				where: { id: CONTACT_ID, ownerUserId: USER_ID },
				withDeleted: true,
				lock: WRITE_LOCK
			});
			expect(manager[write]).toHaveBeenCalledWith(Contact, {
				id: CONTACT_ID
			});
		});

		it("does nothing when it was already done", async () => {
			manager.findOne.mockResolvedValue(
				buildContact({ deletedAt: done })
			);

			await service[action](USER_ID, CONTACT_ID);

			expect(manager[write]).not.toHaveBeenCalled();
		});

		it("throws ContactNotFoundError when it does not exist", async () => {
			await expect(
				service[action](USER_ID, CONTACT_ID)
			).rejects.toBeInstanceOf(ContactNotFoundError);
			expect(manager[write]).not.toHaveBeenCalled();
		});
	});

	describe("findActiveForShare", () => {
		it("locks the user for key share and then the active contacts by id", async () => {
			const contacts = [buildContact()];
			manager.find.mockResolvedValue(contacts);

			await expect(
				service.findActiveForShare(manager as never, USER_ID, [
					CONTACT_ID,
					OTHER_ID
				])
			).resolves.toBe(contacts);
			expect(manager.findOne).toHaveBeenCalledWith("User", {
				where: { id: USER_ID },
				lock: { mode: "for_key_share" }
			});
			expect(manager.find).toHaveBeenCalledWith(Contact, {
				where: { id: In([CONTACT_ID, OTHER_ID]), ownerUserId: USER_ID },
				order: { id: "ASC" },
				lock: { mode: "pessimistic_read" }
			});
			expect(manager.findOne.mock.invocationCallOrder[0]).toBeLessThan(
				manager.find.mock.invocationCallOrder[0]
			);
		});

		it("locks nothing without ids", async () => {
			await expect(
				service.findActiveForShare(manager as never, USER_ID, [])
			).resolves.toEqual([]);
			expect(manager.findOne).not.toHaveBeenCalled();
			expect(manager.find).not.toHaveBeenCalled();
		});
	});

	describe("lockAssignable", () => {
		it("answers the active contact", async () => {
			const contact = buildContact();
			manager.find.mockResolvedValue([contact]);

			await expect(
				service.lockAssignable(manager as never, USER_ID, CONTACT_ID)
			).resolves.toBe(contact);
		});

		it("throws ContactNotFoundError when it is not active", async () => {
			await expect(
				service.lockAssignable(manager as never, USER_ID, CONTACT_ID)
			).rejects.toBeInstanceOf(ContactNotFoundError);
		});
	});
});
