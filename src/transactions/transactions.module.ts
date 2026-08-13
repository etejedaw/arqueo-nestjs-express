import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { Transaction } from "./entities/transaction.entity";
import { TransactionItem } from "./entities/transaction-item.entity";

@Module({
	imports: [TypeOrmModule.forFeature([Transaction, TransactionItem])],
	exports: [TypeOrmModule]
})
export class TransactionsModule {}
