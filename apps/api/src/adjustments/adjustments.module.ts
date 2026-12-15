import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";

import { ContactsModule } from "../contacts/contacts.module";
import { PeriodsModule } from "../periods/periods.module";
import { UsersModule } from "../users/users.module";
import { AdjustmentsController } from "./adjustments.controller";
import { AdjustmentsErrorsFilter } from "./adjustments.errors";
import { AdjustmentsService } from "./adjustments.service";
import { Adjustment } from "./entities/adjustment.entity";

@Module({
	imports: [
		TypeOrmModule.forFeature([Adjustment]),
		PeriodsModule,
		ContactsModule,
		UsersModule
	],
	controllers: [AdjustmentsController],
	providers: [
		AdjustmentsService,
		{ provide: APP_FILTER, useClass: AdjustmentsErrorsFilter }
	],
	exports: [AdjustmentsService]
})
export class AdjustmentsModule {}
