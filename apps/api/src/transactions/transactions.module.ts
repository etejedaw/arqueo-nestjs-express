import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";

import { ContactsModule } from "../contacts/contacts.module";
import { PeriodsModule } from "../periods/periods.module";
import { SectionsModule } from "../sections/sections.module";
import { UsersModule } from "../users/users.module";
import { Transaction } from "./entities/transaction.entity";
import { TransactionItem } from "./entities/transaction-item.entity";
import { SeriesModule } from "./series/series.module";
import { SplitsModule } from "./splits/splits.module";
import { TransactionDebtorsService } from "./transaction-debtors.service";
import { TransactionItemsController } from "./transaction-items.controller";
import { TransactionItemsService } from "./transaction-items.service";
import { TransactionsController } from "./transactions.controller";
import { TransactionsErrorsFilter } from "./transactions.errors";
import { TransactionsService } from "./transactions.service";

@Module({
	imports: [
		TypeOrmModule.forFeature([Transaction, TransactionItem]),
		PeriodsModule,
		SectionsModule,
		ContactsModule,
		UsersModule,
		SeriesModule,
		SplitsModule
	],
	controllers: [TransactionsController, TransactionItemsController],
	providers: [
		TransactionsService,
		TransactionItemsService,
		TransactionDebtorsService,
		{ provide: APP_FILTER, useClass: TransactionsErrorsFilter }
	],
	exports: [TypeOrmModule, TransactionsService]
})
export class TransactionsModule {}
