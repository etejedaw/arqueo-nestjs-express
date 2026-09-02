import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, Repository, SelectQueryBuilder } from "typeorm";

import { SectionsService } from "../sections/sections.service";
import { CreateTransactionDto } from "./dto/create-transaction.dto";
import { UpdateTransactionDto } from "./dto/update-transaction.dto";
import { Transaction } from "./entities/transaction.entity";
import { TransactionItem } from "./entities/transaction-item.entity";
import { isValidShare, withMyShare } from "./helpers/my-share.helper";
import type { Share } from "./interfaces/share.interface";
import type { TransactionSection } from "./interfaces/transaction-section.interface";
import type { TransactionWithShare } from "./interfaces/transaction-with-share.interface";
import {
	InvalidShareError,
	TransactionAmountFromItemsError,
	TransactionNotFoundError
} from "./transactions.errors";

@Injectable()
export class TransactionsService {
	constructor(
		@InjectRepository(Transaction)
		private readonly transactionsRepository: Repository<Transaction>,
		private readonly sectionsService: SectionsService
	) {}

	async findAllByPeriod(
		periodId: string,
		manager: EntityManager = this.transactionsRepository.manager
	): Promise<TransactionWithShare[]> {
		const transactions = await this.queryByPeriod(
			manager,
			periodId
		).getMany();

		return transactions.map(transaction => toWithShare(transaction));
	}

	async findOne(
		periodId: string,
		id: string,
		manager: EntityManager = this.transactionsRepository.manager
	): Promise<TransactionWithShare> {
		const transaction = await this.queryByPeriod(manager, periodId)
			.andWhere("transaction.id = :id", { id })
			.getOne();
		if (!transaction) throw new TransactionNotFoundError(id);

		return toWithShare(transaction);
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

	async create(
		periodId: string,
		createTransactionDto: CreateTransactionDto
	): Promise<TransactionWithShare> {
		const {
			shareType = null,
			shareValue = null,
			notes = null,
			...fields
		} = createTransactionDto;
		this.assertValidShare({ shareType, shareValue });

		return await this.transactionsRepository.manager.transaction(
			async manager => {
				await this.lockSectionForShare(
					manager,
					periodId,
					fields.sectionId
				);
				const transaction = manager.create(Transaction, {
					...fields,
					shareType,
					shareValue,
					notes,
					paidAt: fields.paid ? new Date() : null
				});
				await manager.save(transaction);

				return await this.findOne(periodId, transaction.id, manager);
			}
		);
	}

	async update(
		periodId: string,
		id: string,
		updateTransactionDto: UpdateTransactionDto
	): Promise<TransactionWithShare> {
		return await this.transactionsRepository.manager.transaction(
			async manager => {
				if (updateTransactionDto.sectionId !== undefined)
					await this.lockPeriodForShare(manager, periodId);
				const transaction = await this.lockForUpdate(
					manager,
					periodId,
					id
				);
				const { amount, paid, sectionId } = transaction;
				manager.merge(Transaction, transaction, updateTransactionDto);
				this.assertValidShare(transaction);

				if (transaction.amount !== amount)
					await this.assertWithoutItems(manager, id);
				if (transaction.sectionId !== sectionId)
					await this.lockSectionForShare(
						manager,
						periodId,
						transaction.sectionId
					);
				if (transaction.paid !== paid)
					transaction.paidAt = transaction.paid ? new Date() : null;

				await manager.save(transaction);

				return await this.findOne(periodId, id, manager);
			}
		);
	}

	async remove(periodId: string, id: string): Promise<void> {
		await this.transactionsRepository.manager.transaction(async manager => {
			const transaction = await this.lockForUpdate(manager, periodId, id);
			await manager.remove(transaction);
		});
	}

	private queryByPeriod(
		manager: EntityManager,
		periodId: string
	): SelectQueryBuilder<Transaction> {
		return manager
			.createQueryBuilder(Transaction, "transaction")
			.innerJoinAndSelect("transaction.section", "section")
			.leftJoinAndSelect("transaction.items", "item")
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

	private async lockSectionForShare(
		manager: EntityManager,
		periodId: string,
		sectionId: string
	): Promise<void> {
		const section = await manager.findOne<TransactionSection>("Section", {
			where: { id: sectionId, periodId },
			lock: { mode: "pessimistic_read" }
		});
		if (!section) await this.sectionsService.findOne(periodId, sectionId);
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

function toWithShare(transaction: Transaction): TransactionWithShare {
	return withMyShare(transaction, transaction.section as TransactionSection);
}
