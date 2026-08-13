import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Param,
	ParseIntPipe,
	ParseUUIDPipe,
	Patch,
	Post
} from "@nestjs/common";

import { Auth } from "../auth/decorators/auth.decorator";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import { Serialize } from "../common/decorators/serialize.decorator";
import { PeriodsService } from "../periods/periods.service";
import { CreateSectionDto } from "./dto/create-section.dto";
import { UpdateSectionDto } from "./dto/update-section.dto";
import { Section } from "./entities/section.entity";
import { SectionCode } from "./interfaces/section-code.interface";
import { SectionResponse } from "./responses/section.response";
import { SectionCodeResponse } from "./responses/section-code.response";
import { SectionsService } from "./sections.service";

@Controller()
export class SectionsController {
	constructor(
		private readonly sectionsService: SectionsService,
		private readonly periodsService: PeriodsService
	) {}

	@Auth("sections:read")
	@Serialize(SectionCodeResponse)
	@Get("sections/codes")
	async findCodes(@CurrentUser() user: AuthUser): Promise<SectionCode[]> {
		return await this.sectionsService.findCodes(user.id);
	}

	@Auth("sections:read")
	@Serialize(SectionResponse)
	@Get("periods/:year/:month/sections")
	async findAll(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number
	): Promise<Section[]> {
		const period = await this.periodsService.findOne(user.id, year, month);
		return await this.sectionsService.findAllByPeriod(period.id);
	}

	@Auth("sections:create")
	@Serialize(SectionResponse)
	@Post("periods/:year/:month/sections")
	async create(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number,
		@Body() createSectionDto: CreateSectionDto
	): Promise<Section> {
		const period = await this.periodsService.findOne(user.id, year, month);
		return await this.sectionsService.create(
			user.id,
			period.id,
			createSectionDto
		);
	}

	@Auth("sections:update")
	@Serialize(SectionResponse)
	@Patch("periods/:year/:month/sections/:id")
	async update(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number,
		@Param("id", ParseUUIDPipe) id: string,
		@Body() updateSectionDto: UpdateSectionDto
	): Promise<Section> {
		const period = await this.periodsService.findOne(user.id, year, month);
		return await this.sectionsService.update(
			period.id,
			id,
			updateSectionDto
		);
	}

	@Auth("sections:delete")
	@HttpCode(HttpStatus.NO_CONTENT)
	@Delete("periods/:year/:month/sections/:id")
	async remove(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number,
		@Param("id", ParseUUIDPipe) id: string
	): Promise<void> {
		const period = await this.periodsService.findOne(user.id, year, month);
		await this.sectionsService.remove(period.id, id);
	}
}
