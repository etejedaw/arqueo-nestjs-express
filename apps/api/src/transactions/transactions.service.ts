import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import {
	Brackets,
	EntityManager,
	Repository,
	SelectQueryBuilder
} from "typeorm";

import { sortOrderAfter } from "../common/sorting/sort-order-after";
import { SectionsService } from "../sections/sections.service";
import { CreateTransactionDto } from "./dto/create-transaction.dto";
import { UpdateTransactionDto } from "./dto/update-transaction.dto";
import { Transaction } from "./entities/transaction.entity";
import { TransactionItem } from "./entities/transaction-item.entity";
import { isValidShare, withMyShare } from "./helpers/my-share.helper";
import { seriesChangeFor } from "./helpers/series-change.helper";
import type { Installment } from "./interfaces/installment.interface";
import type { LockedSeriesRows } from "./interfaces/locked-series-rows.interface";
import type { PropagatedTransaction } from "./interfaces/propagated-transaction.interface";
import type { Share } from "./interfaces/share.interface";
import type { TransactionPeriod } from "./interfaces/transaction-period.interface";
import type { TransactionSection } from "./interfaces/transaction-section.interface";
import type { TransactionWithSeries } from "./interfaces/transaction-with-series.interface";
import { TransactionSeries } from "./series/entities/transaction-series.entity";
import type { Propagation } from "./series/interfaces/propagation.interface";
import { SeriesService } from "./series/series.service";
import type { SeriesKind } from "./series/types/series-kind.type";
import type { SeriesRowChanges } from "./series/types/series-row-changes.type";
import { MAX_SERIES_ATTEMPTS, MAX_SORT_ORDER } from "./transactions.constants";
import {
	InvalidShareError,
	TransactionAmountFromItemsError,
	TransactionNotFoundError,
	TransactionSeriesChangedError
} from "./transactions.errors";
import type { SeriesChange } from "./types/series-change.type";
import type { SeriesFlags } from "./types/series-flags.type";
import type { SeriesScope } from "./types/series-scope.type";
import type { TransactionChanges } from "./types/transaction-changes.type";

@Injectable()
export class TransactionsService {
	constructor(
		@InjectRepository(Transaction)
		private readonly transactionsRepository: Repository<Transaction>,
		private readonly sectionsService: SectionsService,
		private readonly seriesService: SeriesService
	) {}

	async findAllByPeriod(
		periodId: string,
		manager: EntityManager = this.transactionsRepository.manager
	): Promise<TransactionWithSeries[]> {
		const transactions = await this.queryByPeriod(
			manager,
			periodId
		).getMany();

		return transactions.map(transaction => toWithSeries(transaction));
	}

	async findOne(
		periodId: string,
		id: string,
		manager: EntityManager = this.transactionsRepository.manager
	): Promise<TransactionWithSeries> {
		const transaction = await this.queryByPeriod(manager, periodId)
			.andWhere("transaction.id = :id", { id })
			.getOne();
		if (!transaction) throw new TransactionNotFoundError(id);

		return toWithSeries(transaction);
	}

	async lockForUpdate(
		manager: EntityManager,
		periodId: string,
		id: string
	): Promise<Transaction> {
		const transaction = await manager
			.createQueryBuilder(Transaction, "transaction")
			.innerJoin("transaction.section", "section")
			.where("transaction.id = :id", { id })
			.andWhere("section.periodId = :periodId", { periodId })
			.setLock("pessimistic_write", undefined, ["transaction"])
			.getOne();
		if (!transaction) throw new TransactionNotFoundError(id);

		return transaction;
	}

	async carryIntoPeriod(
		period: TransactionPeriod,
		manager: EntityManager
	): Promise<void> {
		await this.seriesService.carryIntoPeriod(manager, period);
	}

	async create(
		period: TransactionPeriod,
		createTransactionDto: CreateTransactionDto,
		scope: SeriesScope = "this"
	): Promise<PropagatedTransaction> {
		const {
			shareType = null,
			shareValue = null,
			notes = null,
			recurring,
			installment,
			...fields
		} = createTransactionDto;
		this.assertValidShare({ shareType, shareValue });
		const kind = seriesKindOf(
			recurring ??
				(await this.isRecurringByDefault(period.id, fields.sectionId)),
			installment
		);

		return await this.transactionsRepository.manager.transaction(
			async manager => {
				if (kind) await this.lockUser(manager, period.userId);
				const following =
					kind && scope === "following"
						? await this.seriesService.lockMonthsFrom(
								manager,
								period
							)
						: [];
				const section = await this.lockSectionForShare(
					manager,
					period.id,
					fields.sectionId
				);
				const series = kind
					? await this.seriesService.create(
							manager,
							period.userId,
							kind,
							installment?.total ?? null
						)
					: null;
				const transaction = manager.create(Transaction, {
					...fields,
					sortOrder:
						fields.sortOrder ??
						(await this.findNextSortOrder(manager, section.id)),
					shareType,
					shareValue,
					notes,
					paidAt: fields.paid ? new Date() : null,
					seriesId: series?.id ?? null,
					installmentNumber: installment?.number ?? null
				});
				await manager.save(transaction);

				let propagation: Propagation | null = null;
				if (series) {
					await this.seriesService.endIfCompleted(
						manager,
						series,
						transaction.installmentNumber
					);
					if (scope === "following")
						propagation = await this.seriesService.copyIntoMonths(
							manager,
							transaction,
							series,
							period,
							following,
							section.code
						);
				}

				return {
					...(await this.findOne(period.id, transaction.id, manager)),
					propagation
				};
			}
		);
	}

	async update(
		period: TransactionPeriod,
		id: string,
		updateTransactionDto: UpdateTransactionDto,
		scope: SeriesScope = "this"
	): Promise<PropagatedTransaction> {
		const { recurring, installment, ...changes } = updateTransactionDto;
		if (
			recurring === undefined &&
			installment === undefined &&
			scope === "this"
		)
			return {
				...(await this.updateRow(period.id, id, changes)),
				propagation: null
			};

		return await this.retryOnSeriesChange(
			async () =>
				await this.transactionsRepository.manager.transaction(
					async manager =>
						await this.updateInSeries(
							manager,
							period,
							id,
							changes,
							{ recurring, installment },
							scope
						)
				)
		);
	}

	async remove(
		period: TransactionPeriod,
		id: string,
		scope: SeriesScope = "this"
	): Promise<void> {
		if (scope === "this") {
			await this.transactionsRepository.manager.transaction(
				async manager => {
					const transaction = await this.lockForUpdate(
						manager,
						period.id,
						id
					);
					await manager.remove(transaction);
				}
			);
			return;
		}

		await this.retryOnSeriesChange(async () => {
			await this.transactionsRepository.manager.transaction(
				async manager => {
					await this.removeWithFollowing(manager, period, id);
				}
			);
		});
	}

	private async updateRow(
		periodId: string,
		id: string,
		changes: TransactionChanges
	): Promise<TransactionWithSeries> {
		return await this.transactionsRepository.manager.transaction(
			async manager => {
				if (changes.sectionId !== undefined)
					await this.lockPeriodForShare(manager, periodId);
				const transaction = await this.lockForUpdate(
					manager,
					periodId,
					id
				);
				await this.applyChanges(
					manager,
					periodId,
					transaction,
					changes
				);
				await manager.save(transaction);

				return await this.findOne(periodId, id, manager);
			}
		);
	}

	private async updateInSeries(
		manager: EntityManager,
		period: TransactionPeriod,
		id: string,
		changes: TransactionChanges,
		flags: SeriesFlags,
		scope: SeriesScope
	): Promise<PropagatedTransaction> {
		const seenSeriesId = await this.findSeriesIdOf(manager, period.id, id);
		if (flags.recurring === true || flags.installment !== undefined)
			await this.lockUser(manager, period.userId);
		const series = seenSeriesId
			? await this.seriesService.lock(manager, seenSeriesId)
			: null;
		const change = seriesChangeFor(id, series, flags);
		const startsSeries = isStart(change);
		const keptSeries = startsSeries ? null : series;
		const touchesFollowing =
			change === "end" ||
			(scope === "following" &&
				(startsSeries ||
					(keptSeries !== null && hasFollowingChanges(changes))));

		const following = touchesFollowing
			? await this.seriesService.lockMonthsFrom(manager, period)
			: [];
		if (!touchesFollowing && changes.sectionId !== undefined)
			await this.lockPeriodForShare(manager, period.id);
		const { current, following: followingRows } =
			keptSeries && touchesFollowing
				? await this.lockWithFollowing(
						manager,
						period,
						id,
						keptSeries.id
					)
				: {
						current: await this.lockForUpdate(
							manager,
							period.id,
							id
						),
						following: []
					};
		if (current.seriesId !== seenSeriesId)
			throw new TransactionSeriesChangedError(id);

		await this.applyChanges(manager, period.id, current, changes);

		let propagation: Propagation | null = null;
		if (startsSeries) {
			const newSeries = await this.startSeries(
				manager,
				period,
				current,
				change,
				flags.installment
			);
			if (scope === "following")
				propagation = await this.seriesService.copyIntoMonths(
					manager,
					current,
					newSeries,
					period,
					following,
					await this.sectionCodeOf(manager, current.sectionId)
				);
		} else {
			await manager.save(current);
			if (keptSeries && change === "end") {
				await this.seriesService.end(manager, keptSeries);
				const removed = await this.seriesService.removeRows(
					manager,
					followingRows
				);
				propagation = scope === "following" ? removed : null;
			} else if (keptSeries && scope === "following") {
				propagation = touchesFollowing
					? await this.seriesService.applyToFollowing(
							manager,
							followingRows,
							followingChanges(changes, current),
							changes.sectionId === undefined
								? null
								: await this.sectionCodeOf(
										manager,
										current.sectionId
									)
						)
					: { applied: [], skipped: [] };
			}
		}

		return {
			...(await this.findOne(period.id, id, manager)),
			propagation
		};
	}

	private async removeWithFollowing(
		manager: EntityManager,
		period: TransactionPeriod,
		id: string
	): Promise<void> {
		const seenSeriesId = await this.findSeriesIdOf(manager, period.id, id);
		const series = seenSeriesId
			? await this.seriesService.lock(manager, seenSeriesId)
			: null;
		if (series) await this.seriesService.lockMonthsFrom(manager, period);
		const { current, following } = series
			? await this.lockWithFollowing(manager, period, id, series.id)
			: {
					current: await this.lockForUpdate(manager, period.id, id),
					following: []
				};
		if (current.seriesId !== seenSeriesId)
			throw new TransactionSeriesChangedError(id);

		await manager.remove([current, ...following]);
		if (series) await this.seriesService.end(manager, series);
	}

	private async startSeries(
		manager: EntityManager,
		period: TransactionPeriod,
		transaction: Transaction,
		change: SeriesChange,
		installment: Installment | undefined
	): Promise<TransactionSeries> {
		const series = await this.seriesService.create(
			manager,
			period.userId,
			change === "startInstallment" ? "installment" : "recurring",
			installment?.total ?? null
		);
		transaction.seriesId = series.id;
		transaction.installmentNumber = installment?.number ?? null;
		await manager.save(transaction);
		await this.seriesService.endIfCompleted(
			manager,
			series,
			transaction.installmentNumber
		);

		return series;
	}

	private async applyChanges(
		manager: EntityManager,
		periodId: string,
		transaction: Transaction,
		changes: TransactionChanges
	): Promise<void> {
		const { amount, paid, sectionId } = transaction;
		manager.merge(Transaction, transaction, changes);
		this.assertValidShare(transaction);

		if (transaction.amount !== amount)
			await this.assertWithoutItems(manager, transaction.id);
		if (transaction.sectionId !== sectionId)
			await this.lockSectionForShare(
				manager,
				periodId,
				transaction.sectionId
			);
		if (transaction.paid !== paid)
			transaction.paidAt = transaction.paid ? new Date() : null;
	}

	private async retryOnSeriesChange<Result>(
		work: () => Promise<Result>
	): Promise<Result> {
		for (let attempt = 1; ; attempt++) {
			try {
				return await work();
			} catch (error) {
				if (
					!(error instanceof TransactionSeriesChangedError) ||
					attempt >= MAX_SERIES_ATTEMPTS
				)
					throw error;
			}
		}
	}

	private async findSeriesIdOf(
		manager: EntityManager,
		periodId: string,
		id: string
	): Promise<string | null> {
		const transaction = await manager
			.createQueryBuilder(Transaction, "transaction")
			.select(["transaction.id", "transaction.seriesId"])
			.innerJoin("transaction.section", "section")
			.where("transaction.id = :id", { id })
			.andWhere("section.periodId = :periodId", { periodId })
			.getOne();
		if (!transaction) throw new TransactionNotFoundError(id);

		return transaction.seriesId;
	}

	private async lockWithFollowing(
		manager: EntityManager,
		period: TransactionPeriod,
		id: string,
		seriesId: string
	): Promise<LockedSeriesRows> {
		const rows = await manager
			.createQueryBuilder(Transaction, "transaction")
			.innerJoin("transaction.section", "section")
			.innerJoin("Period", "period", "period.id = section.periodId")
			.where(
				new Brackets(current =>
					current
						.where("transaction.id = :id", { id })
						.andWhere("section.periodId = :periodId", {
							periodId: period.id
						})
				)
			)
			.orWhere(
				new Brackets(following =>
					following
						.where("transaction.seriesId = :seriesId", { seriesId })
						.andWhere("period.userId = :userId", {
							userId: period.userId
						})
						.andWhere(
							"(period.year, period.month) > (:year, :month)",
							{
								year: period.year,
								month: period.month
							}
						)
				)
			)
			.orderBy("transaction.id", "ASC")
			.setLock("pessimistic_write", undefined, ["transaction"])
			.getMany();
		const current = rows.find(row => row.id === id);
		if (!current) throw new TransactionNotFoundError(id);

		return { current, following: rows.filter(row => row.id !== id) };
	}

	private async lockUser(
		manager: EntityManager,
		userId: string
	): Promise<void> {
		await manager.findOne("User", {
			where: { id: userId },
			lock: { mode: "pessimistic_write" }
		});
	}

	private async findNextSortOrder(
		manager: EntityManager,
		sectionId: string
	): Promise<number> {
		const last = await manager.maximum(Transaction, "sortOrder", {
			sectionId
		});

		return sortOrderAfter(last, MAX_SORT_ORDER);
	}

	private queryByPeriod(
		manager: EntityManager,
		periodId: string
	): SelectQueryBuilder<Transaction> {
		return manager
			.createQueryBuilder(Transaction, "transaction")
			.innerJoinAndSelect("transaction.section", "section")
			.leftJoinAndSelect("transaction.items", "item")
			.leftJoinAndSelect("transaction.series", "series")
			.where("section.periodId = :periodId", { periodId })
			.orderBy("transaction.sortOrder", "ASC")
			.addOrderBy("transaction.createdAt", "ASC")
			.addOrderBy("transaction.id", "ASC")
			.addOrderBy("item.date", "ASC")
			.addOrderBy("item.createdAt", "ASC")
			.addOrderBy("item.id", "ASC");
	}

	private async lockPeriodForShare(
		manager: EntityManager,
		periodId: string
	): Promise<void> {
		await manager.findOne("Period", {
			where: { id: periodId },
			lock: { mode: "pessimistic_read" }
		});
	}

	private async isRecurringByDefault(
		periodId: string,
		sectionId: string
	): Promise<boolean> {
		const section =
			await this.transactionsRepository.manager.findOne<TransactionSection>(
				"Section",
				{ where: { id: sectionId, periodId } }
			);

		return section?.recurringByDefault ?? false;
	}

	private async lockSectionForShare(
		manager: EntityManager,
		periodId: string,
		sectionId: string
	): Promise<TransactionSection> {
		const section = await manager.findOne<TransactionSection>("Section", {
			where: { id: sectionId, periodId },
			lock: { mode: "pessimistic_read" }
		});

		return (
			section ?? (await this.sectionsService.findOne(periodId, sectionId))
		);
	}

	private async sectionCodeOf(
		manager: EntityManager,
		sectionId: string
	): Promise<string> {
		const section = await manager.findOneOrFail<TransactionSection>(
			"Section",
			{ where: { id: sectionId } }
		);

		return section.code;
	}

	private async assertWithoutItems(
		manager: EntityManager,
		id: string
	): Promise<void> {
		const hasItems = await manager.exists(TransactionItem, {
			where: { transactionId: id }
		});
		if (hasItems) throw new TransactionAmountFromItemsError(id);
	}

	private assertValidShare(share: Share): void {
		if (!isValidShare(share))
			throw new InvalidShareError(share.shareType, share.shareValue);
	}
}

function toWithSeries(transaction: Transaction): TransactionWithSeries {
	const total = transaction.series?.installmentTotal ?? null;
	const number = transaction.installmentNumber ?? null;

	return {
		...withMyShare(transaction, transaction.section as TransactionSection),
		installment:
			number === null || total === null ? null : { number, total }
	};
}

function seriesKindOf(
	recurring: boolean,
	installment: Installment | undefined
): SeriesKind | null {
	if (installment) return "installment";

	return recurring ? "recurring" : null;
}

function isStart(change: SeriesChange): boolean {
	return change === "startRecurring" || change === "startInstallment";
}

function hasFollowingChanges(changes: TransactionChanges): boolean {
	return (
		changes.description !== undefined ||
		changes.amount !== undefined ||
		changes.shareType !== undefined ||
		changes.shareValue !== undefined ||
		changes.sectionId !== undefined
	);
}

function followingChanges(
	changes: TransactionChanges,
	transaction: Transaction
): SeriesRowChanges {
	return {
		...(changes.description !== undefined && {
			description: transaction.description
		}),
		...(changes.amount !== undefined && { amount: transaction.amount }),
		...((changes.shareType !== undefined ||
			changes.shareValue !== undefined) && {
			shareType: transaction.shareType,
			shareValue: transaction.shareValue
		})
	};
}
