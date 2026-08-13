import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";

import { Section } from "./entities/section.entity";
import { SectionsErrorsFilter } from "./sections.errors";
import { SectionsService } from "./sections.service";

@Module({
	imports: [TypeOrmModule.forFeature([Section])],
	providers: [
		SectionsService,
		{ provide: APP_FILTER, useClass: SectionsErrorsFilter }
	],
	exports: [TypeOrmModule, SectionsService]
})
export class SectionsModule {}
