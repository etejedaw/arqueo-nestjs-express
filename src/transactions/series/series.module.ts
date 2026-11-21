import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { TransactionSeries } from "./entities/transaction-series.entity";
import { SeriesService } from "./series.service";

@Module({
	imports: [TypeOrmModule.forFeature([TransactionSeries])],
	providers: [SeriesService],
	exports: [SeriesService]
})
export class SeriesModule {}
