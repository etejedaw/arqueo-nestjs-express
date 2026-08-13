import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";

import { UsersModule } from "../users/users.module";
import { Period } from "./entities/period.entity";
import { PeriodsController } from "./periods.controller";
import { PeriodsErrorsFilter } from "./periods.errors";
import { PeriodsService } from "./periods.service";

@Module({
	imports: [TypeOrmModule.forFeature([Period]), UsersModule],
	controllers: [PeriodsController],
	providers: [
		PeriodsService,
		{ provide: APP_FILTER, useClass: PeriodsErrorsFilter }
	],
	exports: [PeriodsService, TypeOrmModule]
})
export class PeriodsModule {}
