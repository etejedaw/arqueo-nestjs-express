import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { TransactionItem } from "./entities/transaction-item.entity";
import { Transaction } from "./entities/transaction.entity";

@Module({
	imports: [TypeOrmModule.forFeature([Transaction, TransactionItem])],
	exports: [TypeOrmModule]
})
export class TransactionsModule {}
