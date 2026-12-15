import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";

import { PeriodsService } from "../periods/periods.service";
import { SectionsService } from "../sections/sections.service";
import { TransactionsService } from "../transactions/transactions.service";
import { summarizeMonth } from "./helpers/summarize-month.helper";
import { MonthPeriod } from "./interfaces/month-period.interface";
import type { MonthSummary } from "./interfaces/month-summary.interface";

@Injectable()
export class MonthsService {
	constructor(
		private readonly dataSource: DataSource,
		private readonly periodsService: PeriodsService,
		private readonly sectionsService: SectionsService,
		private readonly transactionsService: TransactionsService
	) {}

	async create(
		userId: string,
		year: number,
		month: number
	): Promise<MonthPeriod> {
		return await this.dataSource.transaction(async manager => {
			const source = await this.periodsService.findNearest(
				userId,
				year,
				month,
				manager
			);
			const period = await this.periodsService.create(
				userId,
				year,
				month,
				manager
			);
			if (source) {
				await this.sectionsService.copyToPeriod(
					userId,
					source.id,
					period.id,
					manager
				);
				await this.transactionsService.carryIntoPeriod(period, manager);
			}

			return period;
		});
	}

	async summarize(
		userId: string,
		year: number,
		month: number
	): Promise<MonthSummary> {
		return await this.dataSource.transaction(
			"REPEATABLE READ",
			async manager => {
				const period = await this.periodsService.findOne(
					userId,
					year,
					month,
					manager
				);
				const sections = await this.sectionsService.findAllByPeriod(
					period.id,
					manager
				);
				const rows = await this.transactionsService.findAllByPeriod(
					period.id,
					manager
				);

				return summarizeMonth(sections, rows);
			}
		);
	}
}
