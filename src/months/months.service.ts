import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";

import { PeriodsService } from "../periods/periods.service";
import { SectionsService } from "../sections/sections.service";
import { MonthPeriod } from "./interfaces/month-period.interface";

@Injectable()
export class MonthsService {
	constructor(
		private readonly dataSource: DataSource,
		private readonly periodsService: PeriodsService,
		private readonly sectionsService: SectionsService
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
					source.id,
					period.id,
					manager
				);
			}

			return period;
		});
	}
}
