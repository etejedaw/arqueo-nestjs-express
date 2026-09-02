import {
	Body,
	Controller,
	Get,
	Param,
	ParseIntPipe,
	Post
} from "@nestjs/common";

import { Auth } from "../auth/decorators/auth.decorator";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import { Serialize } from "../common/decorators/serialize.decorator";
import { CreateMonthDto } from "./dto/create-month.dto";
import type { MonthPeriod } from "./interfaces/month-period.interface";
import type { MonthSummary } from "./interfaces/month-summary.interface";
import { MonthsService } from "./months.service";
import { MonthSummaryResponse } from "./responses/month-summary.response";
import { PeriodResponse } from "./responses/period.response";

@Controller("periods")
export class MonthsController {
	constructor(private readonly monthsService: MonthsService) {}

	@Auth("periods:create")
	@Serialize(PeriodResponse)
	@Post()
	async create(
		@CurrentUser() user: AuthUser,
		@Body() createMonthDto: CreateMonthDto
	): Promise<MonthPeriod> {
		return await this.monthsService.create(
			user.id,
			createMonthDto.year,
			createMonthDto.month
		);
	}

	@Auth("periods:read")
	@Serialize(MonthSummaryResponse)
	@Get(":year/:month/summary")
	async summarize(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number
	): Promise<MonthSummary> {
		return await this.monthsService.summarize(user.id, year, month);
	}
}
