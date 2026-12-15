import { Test } from "@nestjs/testing";

import { JwtAuthGuard } from "../../src/auth/guards/jwt-auth.guard";
import type { AuthUser } from "../../src/auth/interfaces/auth-user.interface";
import { ContactsController } from "../../src/contacts/contacts.controller";
import { ContactsService } from "../../src/contacts/contacts.service";

const CONTACT_ID = "aa11bb22-cc33-4d44-8e55-ff6677889900";
const CONTACT = { id: CONTACT_ID };
const USER: AuthUser = {
	id: "3f1c2a9e-6b1d-4c3e-9a7f-2d5e8b0c4a11",
	name: "Ada",
	email: "ada@arqueo.local",
	isAdmin: false,
	role: "user"
};

describe("ContactsController", () => {
	let controller: ContactsController;
	const contactsService = {
		findAll: jest.fn().mockResolvedValue([CONTACT]),
		findOne: jest.fn().mockResolvedValue(CONTACT),
		create: jest.fn().mockResolvedValue(CONTACT),
		update: jest.fn().mockResolvedValue(CONTACT),
		deactivate: jest.fn().mockResolvedValue(undefined),
		reactivate: jest.fn().mockResolvedValue(undefined)
	};

	beforeEach(async () => {
		jest.clearAllMocks();
		const moduleRef = await Test.createTestingModule({
			controllers: [ContactsController],
			providers: [{ provide: ContactsService, useValue: contactsService }]
		})
			.overrideGuard(JwtAuthGuard)
			.useValue({ canActivate: () => true })
			.compile();

		controller = moduleRef.get(ContactsController);
	});

	it("lists the contacts of the user with the given scope", async () => {
		await expect(
			controller.findAll(USER, { scope: "all" })
		).resolves.toEqual([CONTACT]);
		expect(contactsService.findAll).toHaveBeenCalledWith(USER.id, "all");
	});

	it("finds a contact of the user", async () => {
		await expect(controller.findOne(USER, CONTACT_ID)).resolves.toBe(
			CONTACT
		);
		expect(contactsService.findOne).toHaveBeenCalledWith(
			USER.id,
			CONTACT_ID
		);
	});

	it("creates a contact for the user", async () => {
		const dto = { name: "Prici" };

		await expect(controller.create(USER, dto)).resolves.toBe(CONTACT);
		expect(contactsService.create).toHaveBeenCalledWith(USER.id, dto);
	});

	it("updates a contact of the user", async () => {
		const dto = { name: "Priscila" };

		await expect(controller.update(USER, CONTACT_ID, dto)).resolves.toBe(
			CONTACT
		);
		expect(contactsService.update).toHaveBeenCalledWith(
			USER.id,
			CONTACT_ID,
			dto
		);
	});

	it.each(["deactivate", "reactivate"] as const)(
		"%s a contact of the user without a body",
		async action => {
			await expect(
				controller[action](USER, CONTACT_ID)
			).resolves.toBeUndefined();
			expect(contactsService[action]).toHaveBeenCalledWith(
				USER.id,
				CONTACT_ID
			);
		}
	);
});
