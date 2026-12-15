import { Injectable } from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";

import { AdjustmentsService } from "../adjustments/adjustments.service";
import { ContactsService } from "../contacts/contacts.service";
import { PeriodsService } from "../periods/periods.service";
import { SectionsService } from "../sections/sections.service";
import { TransactionsService } from "../transactions/transactions.service";
import { hasLines, summarizeContact } from "./helpers/summarize-contact.helper";
import type { ContactMonth } from "./interfaces/contact-month.interface";
import type { ContactSummary } from "./interfaces/contact-summary.interface";

@Injectable()
export class ContactSummariesService {
	constructor(
		private readonly dataSource: DataSource,
		private readonly periodsService: PeriodsService,
		private readonly contactsService: ContactsService,
		private readonly sectionsService: SectionsService,
		private readonly transactionsService: TransactionsService,
		private readonly adjustmentsService: AdjustmentsService
	) {}

	async findAll(
		userId: string,
		year: number,
		month: number
	): Promise<ContactSummary[]> {
		return await this.dataSource.transaction(
			"REPEATABLE READ",
			async manager => {
				const contactMonth = await this.findMonth(
					manager,
					userId,
					year,
					month
				);
				const contacts = await this.contactsService.findAll(
					userId,
					"all",
					manager
				);

				return contacts
					.map(contact => summarizeContact(contact, contactMonth))
					.filter(summary => hasLines(summary));
			}
		);
	}

	async findOne(
		userId: string,
		year: number,
		month: number,
		contactId: string
	): Promise<ContactSummary> {
		return await this.dataSource.transaction(
			"REPEATABLE READ",
			async manager => {
				const contactMonth = await this.findMonth(
					manager,
					userId,
					year,
					month
				);
				const contact = await this.contactsService.findOne(
					userId,
					contactId,
					manager
				);

				return summarizeContact(contact, contactMonth);
			}
		);
	}

	private async findMonth(
		manager: EntityManager,
		userId: string,
		year: number,
		month: number
	): Promise<ContactMonth> {
		const { id } = await this.periodsService.findOne(
			userId,
			year,
			month,
			manager
		);

		return {
			sections: await this.sectionsService.findAllByPeriod(id, manager),
			rows: await this.transactionsService.findAllByPeriod(id, manager),
			adjustments: await this.adjustmentsService.findAllByPeriod(
				id,
				manager
			)
		};
	}
}
