import { Module } from "@nestjs/common";

import { PeriodsModule } from "../periods/periods.module";
import { SectionsModule } from "../sections/sections.module";
import { MonthsController } from "./months.controller";
import { MonthsService } from "./months.service";

@Module({
	imports: [PeriodsModule, SectionsModule],
	controllers: [MonthsController],
	providers: [MonthsService]
})
export class MonthsModule {}
