import {
	Controller,
	Get,
	Param,
	ParseIntPipe,
	ParseUUIDPipe
} from "@nestjs/common";

import { Auth } from "../auth/decorators/auth.decorator";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import { Serialize } from "../common/decorators/serialize.decorator";
import { ContactSummariesService } from "./contact-summaries.service";
import type { ContactSummary } from "./interfaces/contact-summary.interface";
import { ContactSummaryResponse } from "./responses/contact-summary.response";
import { ContactTotalResponse } from "./responses/contact-total.response";

@Controller("periods/:year/:month")
export class ContactSummariesController {
	constructor(
		private readonly contactSummariesService: ContactSummariesService
	) {}

	@Auth("periods:read")
	@Serialize(ContactTotalResponse)
	@Get("contact-summaries")
	async findAll(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number
	): Promise<ContactSummary[]> {
		return await this.contactSummariesService.findAll(user.id, year, month);
	}

	@Auth("periods:read")
	@Serialize(ContactSummaryResponse)
	@Get("contacts/:contactId/summary")
	async findOne(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number,
		@Param("contactId", ParseUUIDPipe) contactId: string
	): Promise<ContactSummary> {
		return await this.contactSummariesService.findOne(
			user.id,
			year,
			month,
			contactId
		);
	}
}
