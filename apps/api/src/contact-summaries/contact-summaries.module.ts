import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";

import { AdjustmentsModule } from "../adjustments/adjustments.module";
import { ContactsModule } from "../contacts/contacts.module";
import { PeriodsModule } from "../periods/periods.module";
import { SectionsModule } from "../sections/sections.module";
import { TransactionsModule } from "../transactions/transactions.module";
import { UsersModule } from "../users/users.module";
import { ContactSummariesController } from "./contact-summaries.controller";
import { ContactSummariesErrorsFilter } from "./contact-summaries.errors";
import { ContactSummariesService } from "./contact-summaries.service";

@Module({
	imports: [
		PeriodsModule,
		ContactsModule,
		SectionsModule,
		TransactionsModule,
		AdjustmentsModule,
		UsersModule
	],
	controllers: [ContactSummariesController],
	providers: [
		ContactSummariesService,
		{ provide: APP_FILTER, useClass: ContactSummariesErrorsFilter }
	]
})
export class ContactSummariesModule {}
