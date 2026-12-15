import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import {
	Brackets,
	EntityManager,
	Repository,
	SelectQueryBuilder
} from "typeorm";

import { sortOrderAfter } from "../common/sorting/sort-order-after";
import { ContactsService } from "../contacts/contacts.service";
import { SectionsService } from "../sections/sections.service";
import { CreateTransactionDto } from "./dto/create-transaction.dto";
import { UpdateTransactionDto } from "./dto/update-transaction.dto";
import { Transaction } from "./entities/transaction.entity";
import { TransactionItem } from "./entities/transaction-item.entity";
import { debtorOf } from "./helpers/debtor.helper";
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
import {
	emptyPropagation,
	mergePropagations
} from "./series/helpers/propagation.helper";
import type { Propagation } from "./series/interfaces/propagation.interface";
import { SeriesDebtorChangedError } from "./series/series.errors";
import { SeriesService } from "./series/series.service";
import type { SeriesKind } from "./series/types/series-kind.type";
import type { SeriesRowChanges } from "./series/types/series-row-changes.type";
import { SplitsService } from "./splits/splits.service";
import { TransactionDebtorsService } from "./transaction-debtors.service";
import { MAX_SERIES_ATTEMPTS, MAX_SORT_ORDER } from "./transactions.constants";
import {
	InvalidDebtorError,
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
		private readonly seriesService: SeriesService,
		private readonly splitsService: SplitsService,
		private readonly debtorsService: TransactionDebtorsService,
		private readonly contactsService: ContactsService
	) {}

	async findAllByPeriod(
		periodId: string,
		manager: EntityManager = this.transactionsRepository.manager
	): Promise<TransactionWithSeries[]> {
		const transactions = await this.queryByPeriod(
			manager,
			periodId
		).getMany();

		const debtorRows = await this.findDebtorRows(
			manager,
			periodId,
			transactions
		);

		return transactions.map(transaction =>
			toWithSeries(transaction, debtorRows)
		);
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

		return toWithSeries(
			transaction,
			await this.findDebtorRows(manager, periodId, [transaction])
		);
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
			contactId = null,
			splitContactId = null,
			debtor,
			...fields
		} = createTransactionDto;
		this.assertValidShare({ shareType, shareValue });
		const kind = seriesKindOf(
			recurring ??
				(await this.isRecurringByDefault(period.id, fields.sectionId)),
			installment
		);
		if (debtor && kind !== "installment") throw debtorOutsideInstallment();
		const contactIds = [contactId, splitContactId].filter(
			id => id !== null
		);

		return await this.transactionsRepository.manager.transaction(
			async manager => {
				if (kind) await this.lockUser(manager, period.userId);
				for (const id of contactIds)
					await this.contactsService.lockAssignable(
						manager,
						period.userId,
						id
					);
				const following =
					kind && scope === "following"
						? await this.seriesService.lockMonthsFrom(
								manager,
								period
							)
						: [];
				if (debtor && scope === "this")
					await this.lockPeriodForShare(manager, period.id);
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
					installmentNumber: installment?.number ?? null,
					contactId,
					...(splitContactId && {
						split: { contactId: splitContactId }
					})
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
					if (debtor) {
						const debtorPropagation =
							await this.debtorsService.assign(
								manager,
								{
									transaction,
									series,
									debtorSeries: null,
									period,
									followingMonths: following
								},
								debtor,
								scope
							);
						propagation &&= mergePropagations(
							propagation,
							debtorPropagation
						);
					}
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
		const { recurring, installment, debtor, ...changes } =
			updateTransactionDto;
		if (
			recurring === undefined &&
			installment === undefined &&
			debtor === undefined &&
			scope === "this"
		)
			return {
				...(await this.updateRow(period, id, changes)),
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
							{ recurring, installment, debtor },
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
		period: TransactionPeriod,
		id: string,
		changes: TransactionChanges
	): Promise<TransactionWithSeries> {
		return await this.transactionsRepository.manager.transaction(
			async manager => {
				if (assignsContact(changes))
					await this.lockUserForKeyShare(manager, period.userId);
				if (changes.sectionId !== undefined)
					await this.lockPeriodForShare(manager, period.id);
				const transaction = await this.lockForUpdate(
					manager,
					period.id,
					id
				);
				await this.applyChanges(manager, period, transaction, changes);
				await manager.save(transaction);

				return await this.findOne(period.id, id, manager);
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
		if (
			flags.recurring === true ||
			flags.installment !== undefined ||
			flags.debtor
		)
			await this.lockUser(manager, period.userId);
		else if (assignsContact(changes))
			await this.lockUserForKeyShare(manager, period.userId);
		const locked = seenSeriesId
			? await this.seriesService.lock(manager, seenSeriesId)
			: null;
		const series = locked?.series ?? null;
		const change = seriesChangeFor(id, series, flags);
		if (
			flags.debtor &&
			change !== "startInstallment" &&
			series?.kind !== "installment"
		)
			throw debtorOutsideInstallment();
		const startsSeries = isStart(change);
		const keptSeries = startsSeries ? null : series;
		const touchesFollowing =
			change === "end" ||
			(scope === "following" &&
				(startsSeries ||
					(keptSeries !== null &&
						(hasFollowingChanges(changes) ||
							flags.debtor !== undefined))));

		const following = touchesFollowing
			? await this.seriesService.lockMonthsFrom(manager, period)
			: [];
		if (
			!touchesFollowing &&
			(changes.sectionId !== undefined || flags.debtor)
		)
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

		await this.applyChanges(manager, period, current, changes);

		let propagation: Propagation | null = null;
		let currentSeries = keptSeries;
		if (startsSeries) {
			const newSeries = await this.startSeries(
				manager,
				period,
				current,
				change,
				flags.installment
			);
			currentSeries = newSeries;
			const splits = await this.splitsService.findAll(manager, [id]);
			current.split = splits.at(0) ?? null;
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
				const debtorRemoved = locked?.debtorSeries
					? await this.debtorsService.cutFollowing(
							manager,
							period,
							locked.debtorSeries
						)
					: emptyPropagation();
				propagation =
					scope === "following"
						? mergePropagations(removed, debtorRemoved)
						: null;
			} else if (keptSeries && scope === "following") {
				propagation = hasFollowingChanges(changes)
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
					: emptyPropagation();
			}
		}
		if (currentSeries && flags.debtor !== undefined) {
			const target = {
				transaction: current,
				series: currentSeries,
				debtorSeries: startsSeries
					? null
					: (locked?.debtorSeries ?? null),
				period,
				followingMonths: following
			};
			const debtorScope = change === "end" ? "this" : scope;
			const debtorPropagation = flags.debtor
				? await this.debtorsService.assign(
						manager,
						target,
						flags.debtor,
						debtorScope
					)
				: await this.debtorsService.remove(
						manager,
						target,
						change === "end" ? "following" : scope
					);
			propagation &&= mergePropagations(propagation, debtorPropagation);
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
		const locked = seenSeriesId
			? await this.seriesService.lock(manager, seenSeriesId)
			: null;
		const series = locked?.series;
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
		if (locked?.debtorSeries)
			await this.debtorsService.cutFrom(
				manager,
				period,
				locked.debtorSeries
			);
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
		period: TransactionPeriod,
		transaction: Transaction,
		{ splitContactId, ...changes }: TransactionChanges
	): Promise<void> {
		const { amount, paid, sectionId, contactId } = transaction;
		manager.merge(Transaction, transaction, changes);
		this.assertValidShare(transaction);

		if (transaction.amount !== amount)
			await this.assertWithoutItems(manager, transaction.id);
		if (transaction.sectionId !== sectionId)
			await this.lockSectionForShare(
				manager,
				period.id,
				transaction.sectionId
			);
		if (transaction.paid !== paid)
			transaction.paidAt = transaction.paid ? new Date() : null;
		await this.assertAssignable(
			manager,
			period.userId,
			changes.contactId,
			contactId
		);
		if (splitContactId !== undefined)
			await this.changeSplit(
				manager,
				period.userId,
				transaction.id,
				splitContactId
			);
	}

	private async changeSplit(
		manager: EntityManager,
		userId: string,
		transactionId: string,
		contactId: string | null
	): Promise<void> {
		const splits = await this.splitsService.findAll(manager, [
			transactionId
		]);
		const previousContactId = splits.at(0)?.contactId ?? null;
		if (contactId === previousContactId) return;

		await this.assertAssignable(
			manager,
			userId,
			contactId,
			previousContactId
		);
		await this.splitsService.replace(manager, [transactionId], contactId);
	}

	private async assertAssignable(
		manager: EntityManager,
		userId: string,
		contactId: string | null | undefined,
		previousContactId: string | null
	): Promise<void> {
		if (contactId && contactId !== previousContactId)
			await this.contactsService.lockAssignable(
				manager,
				userId,
				contactId
			);
	}

	private async retryOnSeriesChange<Result>(
		work: () => Promise<Result>
	): Promise<Result> {
		for (let attempt = 1; ; attempt++) {
			try {
				return await work();
			} catch (error) {
				if (!isSeriesChange(error) || attempt >= MAX_SERIES_ATTEMPTS)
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

	private async lockUserForKeyShare(
		manager: EntityManager,
		userId: string
	): Promise<void> {
		await manager.findOne("User", {
			where: { id: userId },
			lock: { mode: "for_key_share" }
		});
	}

	private async findDebtorRows(
		manager: EntityManager,
		periodId: string,
		transactions: Transaction[]
	): Promise<Transaction[]> {
		const seriesIds = transactions.flatMap(
			({ series }) => series?.debtorSeriesId ?? []
		);
		if (seriesIds.length === 0) return [];

		return await manager
			.createQueryBuilder(Transaction, "transaction")
			.innerJoin("transaction.section", "section")
			.where("section.periodId = :periodId", { periodId })
			.andWhere("transaction.seriesId IN (:...seriesIds)", { seriesIds })
			.getMany();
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
			.leftJoinAndSelect("transaction.split", "split")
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

function debtorOutsideInstallment(): InvalidDebtorError {
	return new InvalidDebtorError("Can only be set on an installment");
}

function isSeriesChange(error: unknown): boolean {
	return (
		error instanceof TransactionSeriesChangedError ||
		error instanceof SeriesDebtorChangedError
	);
}

function assignsContact({
	contactId,
	splitContactId
}: TransactionChanges): boolean {
	return !!contactId || !!splitContactId;
}

function toWithSeries(
	transaction: Transaction,
	debtorRows: Transaction[]
): TransactionWithSeries {
	const { series } = transaction;
	const total = transaction.series?.installmentTotal ?? null;
	const number = transaction.installmentNumber ?? null;

	return {
		...withMyShare(transaction, transaction.section as TransactionSection),
		installment:
			number === null || total === null ? null : { number, total },
		splitContactId: transaction.split?.contactId ?? null,
		debtor: series
			? debtorOf(
					series,
					debtorRows.find(
						row => row.seriesId === series.debtorSeriesId
					)
				)
			: null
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
		changes.sectionId !== undefined ||
		changes.contactId !== undefined ||
		changes.splitContactId !== undefined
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
		}),
		...(changes.contactId !== undefined && {
			contactId: transaction.contactId
		}),
		...(changes.splitContactId !== undefined && {
			splitContactId: changes.splitContactId
		})
	};
}
