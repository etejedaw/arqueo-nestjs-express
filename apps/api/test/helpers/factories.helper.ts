import { hashSync } from "bcrypt";
import { DataSource, DeepPartial, ObjectLiteral, Repository } from "typeorm";

import { Adjustment } from "../../src/adjustments/entities/adjustment.entity";
import { Contact } from "../../src/contacts/entities/contact.entity";
import { Period } from "../../src/periods/entities/period.entity";
import { Section } from "../../src/sections/entities/section.entity";
import { Transaction } from "../../src/transactions/entities/transaction.entity";
import { TransactionItem } from "../../src/transactions/entities/transaction-item.entity";
import { TransactionSeries } from "../../src/transactions/series/entities/transaction-series.entity";
import { ExpenseSplit } from "../../src/transactions/splits/entities/expense-split.entity";
import { User } from "../../src/users/entities/user.entity";
import { testApp } from "./app.helper";

export const DEFAULT_PASSWORD = "9f3a0c7e";

const TEST_HASH_ROUNDS = 4;

let sequence = 0;

function repositoryOf<Entity extends ObjectLiteral>(
	entity: new () => Entity
): Repository<Entity> {
	return testApp().get(DataSource).getRepository(entity);
}

async function insert<Entity extends ObjectLiteral>(
	entity: new () => Entity,
	defaults: DeepPartial<Entity>,
	overrides: DeepPartial<Entity>
): Promise<Entity> {
	const repository = repositoryOf(entity);
	const record = repository.merge(repository.create(defaults), overrides);

	return await repository.save(record);
}

export async function createUser(
	overrides: DeepPartial<User> = {}
): Promise<User> {
	sequence++;
	return await insert(
		User,
		{
			name: `User ${sequence}`,
			email: `user${sequence}@arqueo.test`,
			password: "$2b$04$not-a-real-hash",
			isAdmin: false
		},
		overrides
	);
}

export async function createUserWithPassword(
	password = DEFAULT_PASSWORD,
	overrides: DeepPartial<User> = {}
): Promise<User> {
	return await createUser(
		Object.assign({}, overrides, {
			password: hashSync(password, TEST_HASH_ROUNDS)
		})
	);
}

export function usersRepository(): Repository<User> {
	return repositoryOf(User);
}

export async function createPeriod(
	userId: string,
	year: number,
	month: number
): Promise<Period> {
	return await insert(Period, { userId, year, month }, {});
}

export async function createSection(
	periodId: string,
	overrides: DeepPartial<Section> = {}
): Promise<Section> {
	sequence++;
	return await insert(
		Section,
		{
			periodId,
			code: `section-${sequence}`,
			name: `Section ${sequence}`,
			type: "expense"
		},
		overrides
	);
}

export async function createTransaction(
	sectionId: string,
	overrides: DeepPartial<Transaction> = {}
): Promise<Transaction> {
	return await insert(
		Transaction,
		{ sectionId, description: "Arriendo", amount: 973_750 },
		overrides
	);
}

export async function createSeries(
	userId: string,
	overrides: DeepPartial<TransactionSeries> = {}
): Promise<TransactionSeries> {
	return await insert(
		TransactionSeries,
		{ userId, kind: "recurring", installmentTotal: null, endedAt: null },
		overrides
	);
}

export async function seriesById(
	id: string
): Promise<TransactionSeries | null> {
	return await repositoryOf(TransactionSeries).findOne({ where: { id } });
}

export async function createTransactionItem(
	transactionId: string,
	overrides: DeepPartial<TransactionItem> = {}
): Promise<TransactionItem> {
	return await insert(
		TransactionItem,
		{
			transactionId,
			description: "Supermercado",
			amount: 45_990,
			date: "2026-09-03"
		},
		overrides
	);
}

export async function itemsOf(
	transactionId: string
): Promise<TransactionItem[]> {
	return await repositoryOf(TransactionItem).find({
		where: { transactionId },
		order: { date: "ASC", createdAt: "ASC", id: "ASC" }
	});
}

export async function transactionById(id: string): Promise<Transaction | null> {
	return await repositoryOf(Transaction).findOne({ where: { id } });
}

export async function sectionsOf(periodId: string): Promise<Section[]> {
	return await repositoryOf(Section).find({
		where: { periodId },
		order: { sortOrder: "ASC", name: "ASC" }
	});
}

export async function periodsOf(userId: string): Promise<Period[]> {
	return await repositoryOf(Period).find({
		where: { userId },
		order: { year: "ASC", month: "ASC" }
	});
}

export async function createContact(
	ownerUserId: string,
	overrides: DeepPartial<Contact> = {}
): Promise<Contact> {
	return await insert(Contact, { ownerUserId, name: "Prici" }, overrides);
}

export async function createInactiveContact(
	ownerUserId: string,
	overrides: DeepPartial<Contact> = {}
): Promise<Contact> {
	const contact = await createContact(ownerUserId, overrides);
	await repositoryOf(Contact).softDelete({ id: contact.id });

	return contact;
}

export async function contactById(id: string): Promise<Contact | null> {
	return await repositoryOf(Contact).findOne({
		where: { id },
		withDeleted: true
	});
}

export async function createSplit(
	transactionId: string,
	contactId: string
): Promise<ExpenseSplit> {
	return await insert(ExpenseSplit, { transactionId, contactId }, {});
}

export async function createAdjustment(
	periodId: string,
	contactId: string,
	overrides: DeepPartial<Adjustment> = {}
): Promise<Adjustment> {
	return await insert(
		Adjustment,
		{
			periodId,
			contactId,
			description: "Remanente Crédito",
			amount: 90_000
		},
		overrides
	);
}

export async function adjustmentsOf(periodId: string): Promise<Adjustment[]> {
	return await repositoryOf(Adjustment).find({
		where: { periodId },
		order: { sortOrder: "ASC", createdAt: "ASC", id: "ASC" }
	});
}
