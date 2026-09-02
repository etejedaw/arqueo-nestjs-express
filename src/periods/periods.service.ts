import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import {
	EntityManager,
	LessThan,
	MoreThan,
	QueryDeepPartialEntity,
	Repository
} from "typeorm";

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
		month: number,
		manager: EntityManager = this.periodsRepository.manager
	): Promise<Period> {
		this.assertValid(year, month);
		const period = await manager.findOne(Period, {
			where: { userId, year, month }
		});
		if (!period) throw new PeriodNotFoundError(year, month);
		return period;
	}

	async findOneForShare(
		userId: string,
		year: number,
		month: number,
		manager: EntityManager
	): Promise<Period> {
		this.assertValid(year, month);
		const period = await manager.findOne(Period, {
			where: { userId, year, month },
			lock: { mode: "pessimistic_read" }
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
		const period = repository.create({ userId, year, month });
		const inserted = await this.insertUnlessDuplicated(repository, period);
		if (!inserted) throw new PeriodAlreadyExistsError(year, month);

		return period;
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

	private async insertUnlessDuplicated(
		repository: Repository<Period>,
		period: Period
	): Promise<boolean> {
		const result = await repository
			.createQueryBuilder()
			.insert()
			.values(period as QueryDeepPartialEntity<Period>)
			.orIgnore()
			.execute();

		return (result.raw as unknown[]).length > 0;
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
