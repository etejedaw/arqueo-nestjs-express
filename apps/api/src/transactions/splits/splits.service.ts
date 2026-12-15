import { Injectable } from "@nestjs/common";
import { EntityManager, In } from "typeorm";

import { ExpenseSplit } from "./entities/expense-split.entity";

@Injectable()
export class SplitsService {
	async findAll(
		manager: EntityManager,
		transactionIds: string[]
	): Promise<ExpenseSplit[]> {
		if (transactionIds.length === 0) return [];

		return await manager.find(ExpenseSplit, {
			where: { transactionId: In(transactionIds) }
		});
	}

	async replace(
		manager: EntityManager,
		transactionIds: string[],
		contactId: string | null
	): Promise<void> {
		if (transactionIds.length === 0) return;

		await manager.delete(ExpenseSplit, {
			transactionId: In(transactionIds)
		});
		if (contactId === null) return;

		await manager.insert(
			ExpenseSplit,
			transactionIds.map(transactionId => ({ transactionId, contactId }))
		);
	}
}
