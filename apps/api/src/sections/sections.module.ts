import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";

import { ContactsModule } from "../contacts/contacts.module";
import { PeriodsModule } from "../periods/periods.module";
import { UsersModule } from "../users/users.module";
import { Section } from "./entities/section.entity";
import { SectionsController } from "./sections.controller";
import { SectionsErrorsFilter } from "./sections.errors";
import { SectionsService } from "./sections.service";

@Module({
	imports: [
		TypeOrmModule.forFeature([Section]),
		PeriodsModule,
		ContactsModule,
		UsersModule
	],
	controllers: [SectionsController],
	providers: [
		SectionsService,
		{ provide: APP_FILTER, useClass: SectionsErrorsFilter }
	],
	exports: [TypeOrmModule, SectionsService]
})
export class SectionsModule {}
