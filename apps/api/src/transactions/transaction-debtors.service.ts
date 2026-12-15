import { Injectable } from "@nestjs/common";
import { EntityManager } from "typeorm";

import { sortOrderAfter } from "../common/sorting/sort-order-after";
import { ContactsService } from "../contacts/contacts.service";
import { SectionsService } from "../sections/sections.service";
import { Transaction } from "./entities/transaction.entity";
import { TransactionItem } from "./entities/transaction-item.entity";
import { debtorDescription } from "./helpers/debtor.helper";
import type { Debtor } from "./interfaces/debtor.interface";
import type { DebtorTarget } from "./interfaces/debtor-target.interface";
import type { TransactionPeriod } from "./interfaces/transaction-period.interface";
import type { TransactionSection } from "./interfaces/transaction-section.interface";
import { TransactionSeries } from "./series/entities/transaction-series.entity";
import {
	emptyPropagation,
	mergePropagations
} from "./series/helpers/propagation.helper";
import { monthsBetween } from "./series/helpers/series-generation.helper";
import type { Propagation } from "./series/interfaces/propagation.interface";
import type { SeriesRows } from "./series/interfaces/series-rows.interface";
import type { YearMonth } from "./series/interfaces/year-month.interface";
import { SeriesService } from "./series/series.service";
import type { SeriesRowChanges } from "./series/types/series-row-changes.type";
import { MAX_SORT_ORDER } from "./transactions.constants";
import {
	InvalidDebtorError,
	TransactionAmountFromItemsError
} from "./transactions.errors";
import type { SeriesScope } from "./types/series-scope.type";

@Injectable()
export class TransactionDebtorsService {
	constructor(
		private readonly contactsService: ContactsService,
		private readonly sectionsService: SectionsService,
		private readonly seriesService: SeriesService
	) {}

	async assign(
		manager: EntityManager,
		target: DebtorTarget,
		debtor: Debtor,
		scope: SeriesScope
	): Promise<Propagation> {
		const { transaction, series, period, followingMonths } = target;
		const section = await this.lockIncomeSection(
			manager,
			period.id,
			debtor.sectionId
		);
		const debtorSeries =
			target.debtorSeries ??
			(await this.seriesService.create(
				manager,
				period.userId,
				"installment",
				series.installmentTotal
			));
		const rows = await this.seriesService.lockRowsFrom(
			manager,
			period,
			debtorSeries.id
		);
		const { contactId, amount } = debtor;
		const description = debtorDescription(
			transaction.description,
			await this.findContactName(manager, target, rows.current, contactId)
		);
		const changesFor = (touchedRows: Transaction[]): SeriesRowChanges => ({
			contactId,
			amount,
			...(touchedRows.some(row => row.contactId !== contactId) && {
				description
			})
		});
		const movesSection = rows.current?.sectionId !== section.id;
		const current = await this.saveCurrent(
			manager,
			rows.current,
			transaction,
			debtorSeries.id,
			section.id,
			rows.current
				? changesFor([rows.current])
				: { contactId, amount, description }
		);
		const lastMonth = await this.findLastMonthIfCut(manager, series);

		let propagation = emptyPropagation();
		if (scope === "following") {
			const months = followingMonths.filter(
				month =>
					!rows.periodIds.has(month.id) &&
					(lastMonth === null || monthsBetween(month, lastMonth) >= 0)
			);
			propagation = mergePropagations(
				await this.seriesService.applyToFollowing(
					manager,
					rows.following,
					changesFor(rows.following),
					movesSection ? section.code : null
				),
				await this.seriesService.copyIntoMonths(
					manager,
					current,
					debtorSeries,
					period,
					months,
					section.code
				)
			);
		}

		const startsDebtor = series.debtorContactId === null;
		const definesSeries = startsDebtor || scope === "following";
		series.debtorSeriesId = debtorSeries.id;
		if (definesSeries) {
			series.debtorContactId = debtor.contactId;
			series.debtorAmount = debtor.amount;
		}
		await manager.save(series);
		await this.seriesService.syncEnd(manager, debtorSeries, {
			isCut: lastMonth !== null,
			reopens: definesSeries
		});

		return propagation;
	}

	async remove(
		manager: EntityManager,
		{ series, debtorSeries, period }: DebtorTarget,
		scope: SeriesScope
	): Promise<Propagation> {
		if (!debtorSeries) return emptyPropagation();

		const rows = await this.seriesService.lockRowsFrom(
			manager,
			period,
			debtorSeries.id
		);
		await manager.remove(currentOf(rows));
		const propagation =
			scope === "following"
				? await this.seriesService.removeRows(manager, rows.following)
				: emptyPropagation();

		const isLastRow = !(await this.seriesService.findLastPosition(
			manager,
			debtorSeries.id
		));
		if (scope === "following" || isLastRow) {
			await this.seriesService.end(manager, debtorSeries);
			series.debtorContactId = null;
			series.debtorAmount = null;
			await manager.save(series);
		}

		return propagation;
	}

	async cutFollowing(
		manager: EntityManager,
		period: TransactionPeriod,
		debtorSeries: TransactionSeries
	): Promise<Propagation> {
		const rows = await this.seriesService.lockRowsFrom(
			manager,
			period,
			debtorSeries.id
		);
		const propagation = await this.seriesService.removeRows(
			manager,
			rows.following
		);
		await this.seriesService.end(manager, debtorSeries);

		return propagation;
	}

	async cutFrom(
		manager: EntityManager,
		period: TransactionPeriod,
		debtorSeries: TransactionSeries
	): Promise<void> {
		const rows = await this.seriesService.lockRowsFrom(
			manager,
			period,
			debtorSeries.id
		);
		await manager.remove(rowsOf(rows));
		await this.seriesService.end(manager, debtorSeries);
	}

	private async findContactName(
		manager: EntityManager,
		{ series, period }: DebtorTarget,
		current: Transaction | null,
		contactId: string
	): Promise<string> {
		const previousContactId = current?.contactId ?? series.debtorContactId;

		const { name } =
			contactId === previousContactId
				? await this.contactsService.findOne(
						period.userId,
						contactId,
						manager
					)
				: await this.contactsService.lockAssignable(
						manager,
						period.userId,
						contactId
					);

		return name;
	}

	private async saveCurrent(
		manager: EntityManager,
		current: Transaction | null,
		transaction: Transaction,
		debtorSeriesId: string,
		sectionId: string,
		rowChanges: SeriesRowChanges
	): Promise<Transaction> {
		if (current) {
			if (current.amount !== rowChanges.amount)
				await this.assertWithoutItems(manager, current.id);

			return await manager.save(
				Object.assign(current, rowChanges, { sectionId })
			);
		}

		const last = await manager.maximum(Transaction, "sortOrder", {
			sectionId
		});

		return await manager.save(
			manager.create(Transaction, {
				...rowChanges,
				sectionId,
				seriesId: debtorSeriesId,
				installmentNumber: transaction.installmentNumber,
				shareType: null,
				shareValue: null,
				notes: null,
				paid: false,
				paidAt: null,
				sortOrder: sortOrderAfter(last, MAX_SORT_ORDER)
			})
		);
	}

	private async findLastMonthIfCut(
		manager: EntityManager,
		series: TransactionSeries
	): Promise<YearMonth | null> {
		if (series.endedAt === null) return null;

		const last = await this.seriesService.findLastPosition(
			manager,
			series.id
		);

		return last?.installmentNumber === series.installmentTotal
			? null
			: last;
	}

	private async lockIncomeSection(
		manager: EntityManager,
		periodId: string,
		id: string
	): Promise<TransactionSection> {
		const section =
			(await manager.findOne<TransactionSection>("Section", {
				where: { id, periodId },
				lock: { mode: "pessimistic_read" }
			})) ?? (await this.sectionsService.findOne(periodId, id));
		if (section.type !== "income")
			throw new InvalidDebtorError("Must go to an income section");

		return section;
	}

	private async assertWithoutItems(
		manager: EntityManager,
		transactionId: string
	): Promise<void> {
		const hasItems = await manager.exists(TransactionItem, {
			where: { transactionId }
		});
		if (hasItems) throw new TransactionAmountFromItemsError(transactionId);
	}
}

function currentOf({ current }: SeriesRows): Transaction[] {
	return current ? [current] : [];
}

function rowsOf(rows: SeriesRows): Transaction[] {
	return [...currentOf(rows), ...rows.following];
}
