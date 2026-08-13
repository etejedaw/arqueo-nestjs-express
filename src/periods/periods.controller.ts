import {
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Param,
	ParseIntPipe
} from "@nestjs/common";

import { Auth } from "../auth/decorators/auth.decorator";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import { Serialize } from "../common/decorators/serialize.decorator";
import { Period } from "./entities/period.entity";
import { PeriodsService } from "./periods.service";
import { PeriodResponse } from "./responses/period.response";

@Controller("periods")
export class PeriodsController {
	constructor(private readonly periodsService: PeriodsService) {}

	@Auth("periods:read")
	@Serialize(PeriodResponse)
	@Get()
	async findAll(@CurrentUser() user: AuthUser): Promise<Period[]> {
		return await this.periodsService.findAll(user.id);
	}

	@Auth("periods:read")
	@Serialize(PeriodResponse)
	@Get(":year/:month")
	async findOne(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number
	): Promise<Period> {
		return await this.periodsService.findOne(user.id, year, month);
	}

	@Auth("periods:delete")
	@HttpCode(HttpStatus.NO_CONTENT)
	@Delete(":year/:month")
	async remove(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number
	): Promise<void> {
		await this.periodsService.remove(user.id, year, month);
	}
}
