import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";

import { PeriodsModule } from "../periods/periods.module";
import { SectionsModule } from "../sections/sections.module";
import { TransactionsModule } from "../transactions/transactions.module";
import { UsersModule } from "../users/users.module";
import { MonthsController } from "./months.controller";
import { MonthsErrorsFilter } from "./months.errors";
import { MonthsService } from "./months.service";

@Module({
	imports: [PeriodsModule, SectionsModule, TransactionsModule, UsersModule],
	controllers: [MonthsController],
	providers: [
		MonthsService,
		{ provide: APP_FILTER, useClass: MonthsErrorsFilter }
	]
})
export class MonthsModule {}
