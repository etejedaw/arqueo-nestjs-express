import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, Repository } from "typeorm";

import { sortOrderAfter } from "../common/sorting/sort-order-after";
import { ContactsService } from "../contacts/contacts.service";
import { PeriodsService } from "../periods/periods.service";
import { MAX_SORT_ORDER } from "./adjustments.constants";
import { AdjustmentNotFoundError } from "./adjustments.errors";
import { CreateAdjustmentDto } from "./dto/create-adjustment.dto";
import { UpdateAdjustmentDto } from "./dto/update-adjustment.dto";
import { Adjustment } from "./entities/adjustment.entity";

@Injectable()
export class AdjustmentsService {
	constructor(
		@InjectRepository(Adjustment)
		private readonly adjustmentsRepository: Repository<Adjustment>,
		private readonly periodsService: PeriodsService,
		private readonly contactsService: ContactsService
	) {}

	async findAllByPeriod(
		periodId: string,
		manager: EntityManager = this.adjustmentsRepository.manager
	): Promise<Adjustment[]> {
		return await manager.find(Adjustment, {
			where: { periodId },
			order: { sortOrder: "ASC", createdAt: "ASC", id: "ASC" }
		});
	}

	async create(
		userId: string,
		year: number,
		month: number,
		createAdjustmentDto: CreateAdjustmentDto
	): Promise<Adjustment> {
		const { contactId, description, amount, sortOrder } =
			createAdjustmentDto;
		await this.periodsService.findOne(userId, year, month);

		return await this.adjustmentsRepository.manager.transaction(
			async manager => {
				await this.contactsService.lockAssignable(
					manager,
					userId,
					contactId
				);
				const period = await this.periodsService.findOneForShare(
					userId,
					year,
					month,
					manager
				);
				const adjustment = manager.create(Adjustment, {
					contactId,
					description,
					amount,
					periodId: period.id,
					sortOrder:
						sortOrder ??
						(await this.findNextSortOrder(
							manager,
							period.id,
							contactId
						))
				});

				return await manager.save(adjustment);
			}
		);
	}

	async update(
		periodId: string,
		id: string,
		updateAdjustmentDto: UpdateAdjustmentDto
	): Promise<Adjustment> {
		return await this.adjustmentsRepository.manager.transaction(
			async manager => {
				const adjustment = await this.lockForUpdate(
					manager,
					periodId,
					id
				);
				manager.merge(Adjustment, adjustment, updateAdjustmentDto);

				return await manager.save(adjustment);
			}
		);
	}

	async remove(periodId: string, id: string): Promise<void> {
		const { affected } = await this.adjustmentsRepository.delete({
			id,
			periodId
		});
		if (!affected) throw new AdjustmentNotFoundError(id);
	}

	private async findNextSortOrder(
		manager: EntityManager,
		periodId: string,
		contactId: string
	): Promise<number> {
		const last = await manager.maximum(Adjustment, "sortOrder", {
			periodId,
			contactId
		});

		return sortOrderAfter(last, MAX_SORT_ORDER);
	}

	private async lockForUpdate(
		manager: EntityManager,
		periodId: string,
		id: string
	): Promise<Adjustment> {
		const adjustment = await manager.findOne(Adjustment, {
			where: { id, periodId },
			lock: { mode: "pessimistic_write" }
		});
		if (!adjustment) throw new AdjustmentNotFoundError(id);

		return adjustment;
	}
}
