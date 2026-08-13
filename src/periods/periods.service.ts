import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, LessThan, MoreThan, Repository } from "typeorm";

import { Period } from "./entities/period.entity";
import { isValidPeriod } from "./helpers/period-range.helper";
import {
	InvalidPeriodError,
	PeriodAlreadyExistsError,
	PeriodNotFoundError
} from "./periods.errors";

@Injectable()
export class PeriodsService {
	constructor(
		@InjectRepository(Period)
		private readonly periodsRepository: Repository<Period>
	) {}

	async findAll(userId: string): Promise<Period[]> {
		return await this.periodsRepository.find({
			where: { userId },
			order: { year: "ASC", month: "ASC" }
		});
	}

	async findOne(
		userId: string,
		year: number,
		month: number
	): Promise<Period> {
		this.assertValid(year, month);
		const period = await this.periodsRepository.findOne({
			where: { userId, year, month }
		});
		if (!period) throw new PeriodNotFoundError(year, month);
		return period;
	}

	async create(
		userId: string,
		year: number,
		month: number,
		manager?: EntityManager
	): Promise<Period> {
		this.assertValid(year, month);
		const repository = this.repositoryFor(manager);
		const exists = await repository.exists({
			where: { userId, year, month }
		});
		if (exists) throw new PeriodAlreadyExistsError(year, month);

		const period = repository.create({ userId, year, month });
		return await repository.save(period);
	}

	async findNearest(
		userId: string,
		year: number,
		month: number,
		manager?: EntityManager
	): Promise<Period | null> {
		const repository = this.repositoryFor(manager);
		const previous = await repository.findOne({
			where: [
				{ userId, year: LessThan(year) },
				{ userId, year, month: LessThan(month) }
			],
			order: { year: "DESC", month: "DESC" }
		});
		if (previous) return previous;

		return await repository.findOne({
			where: [
				{ userId, year: MoreThan(year) },
				{ userId, year, month: MoreThan(month) }
			],
			order: { year: "ASC", month: "ASC" }
		});
	}

	async remove(userId: string, year: number, month: number): Promise<void> {
		const period = await this.findOne(userId, year, month);
		await this.periodsRepository.delete({ id: period.id });
	}

	private repositoryFor(manager?: EntityManager): Repository<Period> {
		return manager ? manager.getRepository(Period) : this.periodsRepository;
	}

	private assertValid(year: number, month: number): void {
		if (!isValidPeriod(year, month)) {
			throw new InvalidPeriodError(year, month);
		}
	}
}
