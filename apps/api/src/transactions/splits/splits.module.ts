import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { ExpenseSplit } from "./entities/expense-split.entity";
import { SplitsService } from "./splits.service";

@Module({
	imports: [TypeOrmModule.forFeature([ExpenseSplit])],
	providers: [SplitsService],
	exports: [SplitsService]
})
export class SplitsModule {}
