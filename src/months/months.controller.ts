import { Body, Controller, Post } from "@nestjs/common";

import { Auth } from "../auth/decorators/auth.decorator";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import { Serialize } from "../common/decorators/serialize.decorator";
import { CreateMonthDto } from "./dto/create-month.dto";
import type { MonthPeriod } from "./interfaces/month-period.interface";
import { MonthsService } from "./months.service";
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
}
