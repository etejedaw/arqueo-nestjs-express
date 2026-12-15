import {
	Body,
	Controller,
	Delete,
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
import { AdjustmentsService } from "./adjustments.service";
import { CreateAdjustmentDto } from "./dto/create-adjustment.dto";
import { UpdateAdjustmentDto } from "./dto/update-adjustment.dto";
import { Adjustment } from "./entities/adjustment.entity";
import { AdjustmentResponse } from "./responses/adjustment.response";

@Controller("periods/:year/:month/adjustments")
export class AdjustmentsController {
	constructor(
		private readonly adjustmentsService: AdjustmentsService,
		private readonly periodsService: PeriodsService
	) {}

	@Auth("adjustments:create")
	@Serialize(AdjustmentResponse)
	@Post()
	async create(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number,
		@Body() createAdjustmentDto: CreateAdjustmentDto
	): Promise<Adjustment> {
		return await this.adjustmentsService.create(
			user.id,
			year,
			month,
			createAdjustmentDto
		);
	}

	@Auth("adjustments:update")
	@Serialize(AdjustmentResponse)
	@Patch(":id")
	async update(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number,
		@Param("id", ParseUUIDPipe) id: string,
		@Body() updateAdjustmentDto: UpdateAdjustmentDto
	): Promise<Adjustment> {
		const period = await this.periodsService.findOne(user.id, year, month);
		return await this.adjustmentsService.update(
			period.id,
			id,
			updateAdjustmentDto
		);
	}

	@Auth("adjustments:delete")
	@HttpCode(HttpStatus.NO_CONTENT)
	@Delete(":id")
	async remove(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number,
		@Param("id", ParseUUIDPipe) id: string
	): Promise<void> {
		const period = await this.periodsService.findOne(user.id, year, month);
		await this.adjustmentsService.remove(period.id, id);
	}
}
