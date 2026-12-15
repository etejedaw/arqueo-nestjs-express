import { Injectable } from "@nestjs/common";
import { EntityManager, In } from "typeorm";

import { sortOrderAfter } from "../../common/sorting/sort-order-after";
import { Transaction } from "../entities/transaction.entity";
import { TransactionItem } from "../entities/transaction-item.entity";
import type { TransactionPeriod } from "../interfaces/transaction-period.interface";
import { SplitsService } from "../splits/splits.service";
import { MAX_SORT_ORDER } from "../transactions.constants";
import { TransactionSeries } from "./entities/transaction-series.entity";
import {
	chronologically,
	emptyPropagation
} from "./helpers/propagation.helper";
import {
	completesInstallments,
	exceedsInstallments,
	installmentNumberAt,
	isCarriedInto,
	seriesRowCopy
} from "./helpers/series-generation.helper";
import type { LatestSeriesRow } from "./interfaces/latest-series-row.interface";
import type { LockedSeries } from "./interfaces/locked-series.interface";
import type { Propagation } from "./interfaces/propagation.interface";
import type { RowMonth } from "./interfaces/row-month.interface";
import type { SeriesEnding } from "./interfaces/series-ending.interface";
import type { SeriesIdRow } from "./interfaces/series-id-row.interface";
import type { SeriesRowPosition } from "./interfaces/series-row-position.interface";
import type { SeriesRows } from "./interfaces/series-rows.interface";
import type { SeriesSection } from "./interfaces/series-section.interface";
import type { YearMonth } from "./interfaces/year-month.interface";
import { SeriesDebtorChangedError } from "./series.errors";
import type { SeriesKind } from "./types/series-kind.type";
import type { SeriesRowChanges } from "./types/series-row-changes.type";

@Injectable()
export class SeriesService {
	constructor(private readonly splitsService: SplitsService) {}

	async create(
		manager: EntityManager,
		userId: string,
		kind: SeriesKind,
		installmentTotal: number | null
	): Promise<TransactionSeries> {
		const series = manager.create(TransactionSeries, {
			userId,
			kind,
			installmentTotal,
			endedAt: null
		});

		return await manager.save(series);
	}

	async lock(
		manager: EntityManager,
		id: string
	): Promise<LockedSeries | null> {
		const seen = await manager.findOne(TransactionSeries, {
			where: { id }
		});
		if (!seen) return null;

		const locked = await manager.find(TransactionSeries, {
			where: { id: In([id, seen.debtorSeriesId ?? id]) },
			order: { id: "ASC" },
			lock: { mode: "pessimistic_write" }
		});
		const series = locked.find(candidate => candidate.id === id);
		if (!series) return null;
		if (series.debtorSeriesId !== seen.debtorSeriesId)
			throw new SeriesDebtorChangedError(id);

		return {
			series,
			debtorSeries:
				locked.find(({ id: other }) => other === seen.debtorSeriesId) ??
				null
		};
	}

	async end(
		manager: EntityManager,
		series: TransactionSeries
	): Promise<void> {
		if (series.endedAt !== null) return;

		series.endedAt = new Date();
		await manager.save(series);
	}

	async endIfCompleted(
		manager: EntityManager,
		series: TransactionSeries,
		installmentNumber: number | null
	): Promise<void> {
		if (completesInstallments(installmentNumber, series.installmentTotal))
			await this.end(manager, series);
	}

	async syncEnd(
		manager: EntityManager,
		series: TransactionSeries,
		{ isCut, reopens }: SeriesEnding
	): Promise<void> {
		const last = await this.findLastPosition(manager, series.id);
		if (
			isCut ||
			completesInstallments(
				last?.installmentNumber ?? null,
				series.installmentTotal
			)
		) {
			await this.end(manager, series);
			return;
		}
		if (!reopens || series.endedAt === null) return;

		series.endedAt = null;
		await manager.save(series);
	}

	async findLastPosition(
		manager: EntityManager,
		seriesId: string
	): Promise<SeriesRowPosition | null> {
		const last = await manager
			.createQueryBuilder(Transaction, "transaction")
			.select("transaction.installmentNumber", "installmentNumber")
			.addSelect("period.year", "year")
			.addSelect("period.month", "month")
			.innerJoin("transaction.section", "section")
			.innerJoin("Period", "period", "period.id = section.periodId")
			.where("transaction.seriesId = :seriesId", { seriesId })
			.orderBy("period.year", "DESC")
			.addOrderBy("period.month", "DESC")
			.limit(1)
			.getRawOne<SeriesRowPosition>();

		return last ?? null;
	}

	async lockRowsFrom(
		manager: EntityManager,
		period: TransactionPeriod,
		seriesId: string
	): Promise<SeriesRows> {
		const rows = await manager
			.createQueryBuilder(Transaction, "transaction")
			.innerJoin("transaction.section", "section")
			.innerJoin("Period", "period", "period.id = section.periodId")
			.where("transaction.seriesId = :seriesId", { seriesId })
			.andWhere("(period.year, period.month) >= (:year, :month)", {
				year: period.year,
				month: period.month
			})
			.orderBy("transaction.id", "ASC")
			.setLock("pessimistic_write", undefined, ["transaction"])
			.getMany();
		const months = await this.findRowMonths(manager, rows);
		const currentId = months.find(
			({ periodId }) => periodId === period.id
		)?.id;

		return {
			current: rows.find(({ id }) => id === currentId) ?? null,
			following: rows.filter(({ id }) => id !== currentId),
			periodIds: new Set(months.map(({ periodId }) => periodId))
		};
	}

	async lockMonthsFrom(
		manager: EntityManager,
		period: TransactionPeriod
	): Promise<TransactionPeriod[]> {
		const months = await manager
			.createQueryBuilder<TransactionPeriod>("Period", "period")
			.where("period.userId = :userId", { userId: period.userId })
			.andWhere("(period.year, period.month) >= (:year, :month)", {
				year: period.year,
				month: period.month
			})
			.orderBy("period.id", "ASC")
			.setLock("pessimistic_read")
			.getMany();

		return months
			.filter(month => month.id !== period.id)
			.sort(chronologically);
	}

	async carryIntoPeriod(
		manager: EntityManager,
		period: TransactionPeriod
	): Promise<void> {
		const candidateIds = await this.findSeriesIdsBefore(manager, period);
		if (candidateIds.length === 0) return;

		const seriesList = await manager.find(TransactionSeries, {
			where: { id: In(candidateIds) },
			order: { id: "ASC" },
			lock: { mode: "pessimistic_write" }
		});
		const latestRows = await this.findLatestRowsBefore(
			manager,
			candidateIds,
			period
		);
		const withRowAfter = await this.findSeriesIdsAfter(
			manager,
			candidateIds,
			period
		);
		const sections = await manager.find<SeriesSection>("Section", {
			where: { periodId: period.id }
		});
		const sectionIdByCode = new Map(
			sections.map(section => [section.code, section.id])
		);
		const sources = await manager.find(Transaction, {
			where: { id: In(latestRows.map(row => row.id)) },
			relations: { split: true },
			order: { sortOrder: "ASC", createdAt: "ASC", id: "ASC" }
		});

		const copies: Transaction[] = [];
		const completed: TransactionSeries[] = [];
		const nextSortOrderBySection = new Map<string, number>();
		for (const source of sources) {
			const latest = latestRows.find(row => row.id === source.id);
			const series = seriesList.find(({ id }) => id === latest?.seriesId);
			const sectionId = latest && sectionIdByCode.get(latest.code);
			if (!latest || !series || !sectionId) continue;
			if (
				!isCarriedInto(
					period,
					series,
					latest,
					withRowAfter.has(series.id)
				)
			)
				continue;

			const installmentNumber = installmentNumberAt(latest, period);
			const sortOrder = nextSortOrderBySection.get(sectionId) ?? 0;
			nextSortOrderBySection.set(sectionId, sortOrder + 1);
			copies.push(
				manager.create(
					Transaction,
					seriesRowCopy(
						source,
						sectionId,
						installmentNumber,
						sortOrder
					)
				)
			);
			if (
				completesInstallments(
					installmentNumber,
					series.installmentTotal
				)
			)
				completed.push(series);
		}

		await manager.save(copies);
		for (const series of completed) await this.end(manager, series);
	}

	async copyIntoMonths(
		manager: EntityManager,
		row: Transaction,
		series: TransactionSeries,
		period: TransactionPeriod,
		months: TransactionPeriod[],
		sectionCode: string
	): Promise<Propagation> {
		const sectionIdByPeriod = await this.lockSectionsByCode(
			manager,
			sectionCode,
			months.map(month => month.id)
		);
		const position = {
			...toYearMonth(period),
			installmentNumber: row.installmentNumber
		};
		const propagation = emptyPropagation();
		const copies: Transaction[] = [];
		let lastInstallmentNumber: number | null = null;

		for (const month of months) {
			const installmentNumber = installmentNumberAt(position, month);
			if (exceedsInstallments(installmentNumber, series.installmentTotal))
				continue;

			const sectionId = sectionIdByPeriod.get(month.id);
			if (!sectionId) {
				propagation.skipped.push(toYearMonth(month));
				continue;
			}
			const lastSortOrder = await manager.maximum(
				Transaction,
				"sortOrder",
				{ sectionId }
			);
			copies.push(
				manager.create(
					Transaction,
					seriesRowCopy(
						row,
						sectionId,
						installmentNumber,
						sortOrderAfter(lastSortOrder, MAX_SORT_ORDER)
					)
				)
			);
			propagation.applied.push(toYearMonth(month));
			lastInstallmentNumber = installmentNumber;
		}

		await manager.save(copies);
		await this.endIfCompleted(manager, series, lastInstallmentNumber);

		return propagation;
	}

	async applyToFollowing(
		manager: EntityManager,
		rows: Transaction[],
		changes: SeriesRowChanges,
		sectionCode: string | null
	): Promise<Propagation> {
		const months = await this.findRowMonths(manager, rows);
		const sectionIdByPeriod =
			sectionCode === null
				? new Map<string, string>()
				: await this.lockSectionsByCode(
						manager,
						sectionCode,
						months.map(month => month.periodId)
					);
		const rowsWithItems =
			changes.amount === undefined
				? new Set<string>()
				: await this.findRowsWithItems(manager, rows);
		const propagation = emptyPropagation();
		const changed: Transaction[] = [];

		for (const month of months) {
			const row = rows.find(({ id }) => id === month.id);
			if (!row) continue;

			const sectionId = sectionIdByPeriod.get(month.periodId);
			if (sectionCode !== null && !sectionId) {
				propagation.skipped.push(toYearMonth(month));
				continue;
			}
			const { amount, splitContactId: _, ...fields } = changes;
			Object.assign(row, fields);
			if (amount !== undefined && !rowsWithItems.has(row.id))
				row.amount = amount;
			if (sectionId) row.sectionId = sectionId;
			changed.push(row);
			propagation.applied.push(toYearMonth(month));
		}

		await manager.save(changed);
		if (changes.splitContactId !== undefined)
			await this.splitsService.replace(
				manager,
				changed.map(({ id }) => id),
				changes.splitContactId
			);

		return propagation;
	}

	async removeRows(
		manager: EntityManager,
		rows: Transaction[]
	): Promise<Propagation> {
		const months = await this.findRowMonths(manager, rows);
		await manager.remove(rows);

		return {
			applied: months.map(month => toYearMonth(month)),
			skipped: []
		};
	}

	private async findSeriesIdsBefore(
		manager: EntityManager,
		period: TransactionPeriod
	): Promise<string[]> {
		const rows = await manager
			.createQueryBuilder(Transaction, "transaction")
			.select("transaction.seriesId", "seriesId")
			.distinct(true)
			.innerJoin("transaction.section", "section")
			.innerJoin("Period", "period", "period.id = section.periodId")
			.where("period.userId = :userId", { userId: period.userId })
			.andWhere("(period.year, period.month) < (:year, :month)", {
				year: period.year,
				month: period.month
			})
			.andWhere("transaction.seriesId IS NOT NULL")
			.getRawMany<SeriesIdRow>();

		return rows.map(row => row.seriesId);
	}

	private async findSeriesIdsAfter(
		manager: EntityManager,
		seriesIds: string[],
		period: TransactionPeriod
	): Promise<Set<string>> {
		const rows = await manager
			.createQueryBuilder(Transaction, "transaction")
			.select("transaction.seriesId", "seriesId")
			.distinct(true)
			.innerJoin("transaction.section", "section")
			.innerJoin("Period", "period", "period.id = section.periodId")
			.where("transaction.seriesId IN (:...seriesIds)", { seriesIds })
			.andWhere("(period.year, period.month) > (:year, :month)", {
				year: period.year,
				month: period.month
			})
			.getRawMany<SeriesIdRow>();

		return new Set(rows.map(row => row.seriesId));
	}

	private async findLatestRowsBefore(
		manager: EntityManager,
		seriesIds: string[],
		period: TransactionPeriod
	): Promise<LatestSeriesRow[]> {
		return await manager
			.createQueryBuilder(Transaction, "transaction")
			.select("transaction.id", "id")
			.addSelect("transaction.seriesId", "seriesId")
			.addSelect("transaction.installmentNumber", "installmentNumber")
			.addSelect("section.code", "code")
			.addSelect("period.year", "year")
			.addSelect("period.month", "month")
			.distinctOn(["transaction.seriesId"])
			.innerJoin("transaction.section", "section")
			.innerJoin("Period", "period", "period.id = section.periodId")
			.where("transaction.seriesId IN (:...seriesIds)", { seriesIds })
			.andWhere("(period.year, period.month) < (:year, :month)", {
				year: period.year,
				month: period.month
			})
			.orderBy("transaction.seriesId", "ASC")
			.addOrderBy("period.year", "DESC")
			.addOrderBy("period.month", "DESC")
			.addOrderBy("transaction.createdAt", "DESC")
			.addOrderBy("transaction.id", "DESC")
			.getRawMany<LatestSeriesRow>();
	}

	private async findRowMonths(
		manager: EntityManager,
		rows: Transaction[]
	): Promise<RowMonth[]> {
		if (rows.length === 0) return [];

		const months = await manager
			.createQueryBuilder(Transaction, "transaction")
			.select("transaction.id", "id")
			.addSelect("period.id", "periodId")
			.addSelect("period.year", "year")
			.addSelect("period.month", "month")
			.innerJoin("transaction.section", "section")
			.innerJoin("Period", "period", "period.id = section.periodId")
			.where("transaction.id IN (:...ids)", {
				ids: rows.map(({ id }) => id)
			})
			.getRawMany<RowMonth>();

		return months.sort(chronologically);
	}

	private async lockSectionsByCode(
		manager: EntityManager,
		code: string,
		periodIds: string[]
	): Promise<Map<string, string>> {
		if (periodIds.length === 0) return new Map();

		const sections = await manager.find<SeriesSection>("Section", {
			where: { code, periodId: In(periodIds) },
			order: { id: "ASC" },
			lock: { mode: "pessimistic_read" }
		});

		return new Map(sections.map(section => [section.periodId, section.id]));
	}

	private async findRowsWithItems(
		manager: EntityManager,
		rows: Transaction[]
	): Promise<Set<string>> {
		if (rows.length === 0) return new Set();

		const items = await manager.find(TransactionItem, {
			where: { transactionId: In(rows.map(({ id }) => id)) },
			select: { transactionId: true }
		});

		return new Set(items.map(item => item.transactionId));
	}
}

function toYearMonth({ year, month }: YearMonth): YearMonth {
	return { year, month };
}
