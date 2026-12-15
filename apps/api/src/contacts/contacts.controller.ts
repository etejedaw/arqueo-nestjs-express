import {
	Body,
	Controller,
	Get,
	HttpCode,
	HttpStatus,
	Param,
	ParseUUIDPipe,
	Patch,
	Post,
	Query
} from "@nestjs/common";

import { Auth } from "../auth/decorators/auth.decorator";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import { Serialize } from "../common/decorators/serialize.decorator";
import { ContactsService } from "./contacts.service";
import { ContactScopeDto } from "./dto/contact-scope.dto";
import { CreateContactDto } from "./dto/create-contact.dto";
import { UpdateContactDto } from "./dto/update-contact.dto";
import { Contact } from "./entities/contact.entity";
import { ContactResponse } from "./responses/contact.response";

@Controller("contacts")
export class ContactsController {
	constructor(private readonly contactsService: ContactsService) {}

	@Auth("contacts:read")
	@Serialize(ContactResponse)
	@Get()
	async findAll(
		@CurrentUser() user: AuthUser,
		@Query() { scope }: ContactScopeDto
	): Promise<Contact[]> {
		return await this.contactsService.findAll(user.id, scope);
	}

	@Auth("contacts:read")
	@Serialize(ContactResponse)
	@Get(":id")
	async findOne(
		@CurrentUser() user: AuthUser,
		@Param("id", ParseUUIDPipe) id: string
	): Promise<Contact> {
		return await this.contactsService.findOne(user.id, id);
	}

	@Auth("contacts:create")
	@Serialize(ContactResponse)
	@Post()
	async create(
		@CurrentUser() user: AuthUser,
		@Body() createContactDto: CreateContactDto
	): Promise<Contact> {
		return await this.contactsService.create(user.id, createContactDto);
	}

	@Auth("contacts:update")
	@Serialize(ContactResponse)
	@Patch(":id")
	async update(
		@CurrentUser() user: AuthUser,
		@Param("id", ParseUUIDPipe) id: string,
		@Body() updateContactDto: UpdateContactDto
	): Promise<Contact> {
		return await this.contactsService.update(user.id, id, updateContactDto);
	}

	@Auth("contacts:update")
	@HttpCode(HttpStatus.NO_CONTENT)
	@Patch(":id/deactivate")
	async deactivate(
		@CurrentUser() user: AuthUser,
		@Param("id", ParseUUIDPipe) id: string
	): Promise<void> {
		await this.contactsService.deactivate(user.id, id);
	}

	@Auth("contacts:update")
	@HttpCode(HttpStatus.NO_CONTENT)
	@Patch(":id/reactivate")
	async reactivate(
		@CurrentUser() user: AuthUser,
		@Param("id", ParseUUIDPipe) id: string
	): Promise<void> {
		await this.contactsService.reactivate(user.id, id);
	}
}
