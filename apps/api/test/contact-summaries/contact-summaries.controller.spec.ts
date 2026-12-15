import { Test } from "@nestjs/testing";

import { JwtAuthGuard } from "../../src/auth/guards/jwt-auth.guard";
import type { AuthUser } from "../../src/auth/interfaces/auth-user.interface";
import { ContactSummariesController } from "../../src/contact-summaries/contact-summaries.controller";
import { ContactSummariesService } from "../../src/contact-summaries/contact-summaries.service";

const CONTACT_ID = "aa11bb22-cc33-4d44-8e55-ff6677889900";
const SUMMARY = { total: 810_000 };
const USER: AuthUser = {
	id: "3f1c2a9e-6b1d-4c3e-9a7f-2d5e8b0c4a11",
	name: "Ada",
	email: "ada@arqueo.local",
	isAdmin: false,
	role: "user"
};

describe("ContactSummariesController", () => {
	let controller: ContactSummariesController;
	const contactSummariesService = {
		findAll: jest.fn().mockResolvedValue([SUMMARY]),
		findOne: jest.fn().mockResolvedValue(SUMMARY)
	};

	beforeEach(async () => {
		jest.clearAllMocks();
		const moduleRef = await Test.createTestingModule({
			controllers: [ContactSummariesController],
			providers: [
				{
					provide: ContactSummariesService,
					useValue: contactSummariesService
				}
			]
		})
			.overrideGuard(JwtAuthGuard)
			.useValue({ canActivate: () => true })
			.compile();

		controller = moduleRef.get(ContactSummariesController);
	});

	it("lists the summaries of the user's month", async () => {
		await expect(controller.findAll(USER, 2026, 12)).resolves.toEqual([
			SUMMARY
		]);
		expect(contactSummariesService.findAll).toHaveBeenCalledWith(
			USER.id,
			2026,
			12
		);
	});

	it("summarizes a contact in the user's month", async () => {
		await expect(
			controller.findOne(USER, 2026, 12, CONTACT_ID)
		).resolves.toBe(SUMMARY);
		expect(contactSummariesService.findOne).toHaveBeenCalledWith(
			USER.id,
			2026,
			12,
			CONTACT_ID
		);
	});
});
