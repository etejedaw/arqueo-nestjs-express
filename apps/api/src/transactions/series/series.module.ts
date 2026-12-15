import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { SplitsModule } from "../splits/splits.module";
import { TransactionSeries } from "./entities/transaction-series.entity";
import { SeriesService } from "./series.service";

@Module({
	imports: [TypeOrmModule.forFeature([TransactionSeries]), SplitsModule],
	providers: [SeriesService],
	exports: [SeriesService]
})
export class SeriesModule {}
