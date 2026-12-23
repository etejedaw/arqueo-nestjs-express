import { ConsoleLogger, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { TypeOrmModule } from "@nestjs/typeorm";
import { validateSync } from "class-validator";
import { DataSource } from "typeorm";

import { AdjustmentsModule } from "../src/adjustments/adjustments.module";
import { AdjustmentsService } from "../src/adjustments/adjustments.service";
import appConfig from "../src/common/config/app.config";
import databaseConfig from "../src/common/config/database.config";
import { HashingModule } from "../src/common/hashing/hashing.module";
import { HashingService } from "../src/common/hashing/hashing.service";
import { ContactsModule } from "../src/contacts/contacts.module";
import { ContactsService } from "../src/contacts/contacts.service";
import type { Contact } from "../src/contacts/entities/contact.entity";
import { MonthsModule } from "../src/months/months.module";
import { MonthsService } from "../src/months/months.service";
import type { Period } from "../src/periods/entities/period.entity";
import { PeriodsModule } from "../src/periods/periods.module";
import { PeriodsService } from "../src/periods/periods.service";
import type { Section } from "../src/sections/entities/section.entity";
import { SectionsModule } from "../src/sections/sections.module";
import { SectionsService } from "../src/sections/sections.service";
import type { SectionType } from "../src/sections/types/section-type.type";
import { TransactionItemsService } from "../src/transactions/transaction-items.service";
import { TransactionsModule } from "../src/transactions/transactions.module";
import { TransactionsService } from "../src/transactions/transactions.service";
import type { SeriesScope } from "../src/transactions/types/series-scope.type";
import type { ShareType } from "../src/transactions/types/share-type.type";
import { ChangePasswordDto } from "../src/users/dto/change-password.dto";
import type { User } from "../src/users/entities/user.entity";
import { UsersModule } from "../src/users/users.module";
import { UsersService } from "../src/users/users.service";

const logger = new ConsoleLogger("SeedDev");

const LOCAL_DATABASE_HOSTS = ["127.0.0.1", "localhost", "::1"];

const SEED_PASSWORD = "DevSeed123";

const SEED_TIME_ZONE = "America/Santiago";

interface SeedUser {
	name: string;
	email: string;
	isAdmin: boolean;
}

interface SeedShare {
	shareType?: ShareType;
	shareValue?: number;
}

interface SeedSection extends SeedShare {
	name: string;
	type: SectionType;
	description?: string;
	countsInTotal?: boolean;
	recurringByDefault?: boolean;
	defaultContact?: string;
}

interface SeedItem extends SeedShare {
	description: string;
	amount: number;
	day: number;
}

interface SeedRow extends SeedShare {
	section: string;
	description: string;
	amount: number;
	recurring?: boolean;
	installment?: { number: number; total: number };
	debtor?: { contact: string; amount: number; section: string };
	contact?: string;
	splitContact?: string;
	notes?: string;
	items?: SeedItem[];
}

interface SeedAmountChange {
	description: string;
	amount: number;
	scope: SeriesScope;
}

interface SeedAdjustment {
	contact: string;
	description: string;
	amount: number;
}

interface SeedMonth {
	offset: number;
	rows: SeedRow[];
	amountChanges: SeedAmountChange[];
	adjustments: SeedAdjustment[];
	paid: "all" | "none" | string[];
}

interface SeedServices {
	contacts: ContactsService;
	months: MonthsService;
	periods: PeriodsService;
	sections: SectionsService;
	transactions: TransactionsService;
	items: TransactionItemsService;
	adjustments: AdjustmentsService;
}

interface SeedContext {
	owner: User;
	services: SeedServices;
	contacts: Map<string, Contact>;
}

interface YearMonth {
	year: number;
	month: number;
}

const SEED_USERS: SeedUser[] = [
	{ name: "Admin Seed", email: "seed-admin@arqueo.local", isAdmin: true },
	{ name: "Usuario Seed", email: "seed-user@arqueo.local", isAdmin: false }
];

const FINANCES_OWNER_EMAIL = "seed-user@arqueo.local";

const SEED_CONTACTS = ["Camila", "Diego", "Andrés"];

const DEACTIVATED_CONTACTS = ["Andrés"];

const SEED_SECTIONS: SeedSection[] = [
	{ name: "Sueldo", type: "income", recurringByDefault: true },
	{ name: "Otros ingresos", type: "income" },
	{
		name: "Hogar",
		type: "expense",
		description: "Gastos de la casa, mitad y mitad con Camila",
		recurringByDefault: true,
		shareType: "percent",
		shareValue: 50,
		defaultContact: "Camila"
	},
	{ name: "Tarjeta de crédito", type: "expense", recurringByDefault: true },
	{ name: "Cuotas", type: "expense" },
	{
		name: "Suscripciones",
		type: "expense",
		description: "Se cargan a la tarjeta, ya vienen en su pago",
		countsInTotal: false,
		recurringByDefault: true
	},
	{ name: "Personal", type: "expense" }
];

const SEED_MONTHS: SeedMonth[] = [
	{
		offset: -2,
		rows: [
			{ section: "Sueldo", description: "Sueldo", amount: 1_850_000 },
			{
				section: "Otros ingresos",
				description: "Venta bicicleta",
				amount: 120_000
			},
			{ section: "Hogar", description: "Arriendo", amount: 650_000 },
			{ section: "Hogar", description: "Gastos comunes", amount: 85_000 },
			{ section: "Hogar", description: "Internet", amount: 25_990 },
			{ section: "Hogar", description: "Luz", amount: 32_400 },
			{
				section: "Hogar",
				description: "Supermercado",
				amount: 0,
				recurring: false,
				items: [
					{ description: "Lider", amount: 45_300, day: 3 },
					{ description: "Jumbo", amount: 62_150, day: 14 },
					{ description: "Feria", amount: 18_000, day: 21 }
				]
			},
			{
				section: "Tarjeta de crédito",
				description: "Pago tarjeta",
				amount: 380_000
			},
			{
				section: "Cuotas",
				description: "Notebook",
				amount: 95_000,
				installment: { number: 3, total: 12 },
				debtor: {
					contact: "Diego",
					amount: 35_000,
					section: "Otros ingresos"
				}
			},
			{
				section: "Cuotas",
				description: "Sillón",
				amount: 60_000,
				installment: { number: 7, total: 8 }
			},
			{
				section: "Suscripciones",
				description: "Streaming",
				amount: 9_990
			},
			{ section: "Suscripciones", description: "Música", amount: 6_490 },
			{ section: "Suscripciones", description: "Nube", amount: 2_990 },
			{ section: "Personal", description: "Peluquería", amount: 15_000 },
			{
				section: "Personal",
				description: "Entradas concierto",
				amount: 70_000,
				contact: "Diego",
				notes: "Diego me devuelve su entrada"
			},
			{
				section: "Personal",
				description: "Préstamo",
				amount: 50_000,
				contact: "Andrés"
			},
			{
				section: "Personal",
				description: "Regalo cumpleaños",
				amount: 40_000,
				shareType: "percent",
				shareValue: 50,
				splitContact: "Diego"
			},
			{
				section: "Personal",
				description: "Devolución compra",
				amount: -19_990
			}
		],
		amountChanges: [],
		adjustments: [],
		paid: "all"
	},
	{
		offset: -1,
		rows: [
			{
				section: "Hogar",
				description: "Supermercado",
				amount: 0,
				recurring: false,
				items: [
					{ description: "Lider", amount: 51_870, day: 2 },
					{
						description: "Snacks oficina",
						amount: 8_990,
						day: 9,
						shareType: "percent",
						shareValue: 100
					},
					{ description: "Jumbo", amount: 58_400, day: 17 }
				]
			},
			{ section: "Personal", description: "Farmacia", amount: 12_400 }
		],
		amountChanges: [{ description: "Luz", amount: 29_800, scope: "this" }],
		adjustments: [
			{
				contact: "Camila",
				description: "Saldo a favor del mes anterior",
				amount: -15_000
			}
		],
		paid: "all"
	},
	{
		offset: 0,
		rows: [
			{
				section: "Hogar",
				description: "Supermercado",
				amount: 0,
				recurring: false,
				items: [{ description: "Lider", amount: 47_250, day: 4 }]
			},
			{
				section: "Personal",
				description: "Cena cumpleaños",
				amount: 48_000,
				contact: "Diego"
			}
		],
		amountChanges: [
			{
				description: "Gastos comunes",
				amount: 89_000,
				scope: "following"
			}
		],
		adjustments: [
			{
				contact: "Diego",
				description: "Remanente crédito",
				amount: 8_000
			}
		],
		paid: ["Sueldo", "Arriendo", "Gastos comunes", "Internet", "Notebook"]
	},
	{
		offset: 1,
		rows: [
			{
				section: "Personal",
				description: "Mantención auto",
				amount: 180_000
			}
		],
		amountChanges: [],
		adjustments: [],
		paid: "none"
	}
];

function assertDevelopmentEnvironment(): void {
	const { nodeEnv } = appConfig();
	if (nodeEnv !== "dev")
		throw new Error(
			`Refusing to seed: NODE_ENV is "${nodeEnv}", expected "dev"`
		);

	const options = databaseConfig();
	const host = options.type === "postgres" ? (options.host ?? "") : "";
	if (!LOCAL_DATABASE_HOSTS.includes(host))
		throw new Error(
			`Refusing to seed: DB_HOST "${host}" is not a local database`
		);
}

function assertSeedPasswordIsValid(): void {
	const errors = validateSync(
		Object.assign(new ChangePasswordDto(), { password: SEED_PASSWORD })
	);
	if (errors.length > 0)
		throw new Error(
			`Seed password breaks the password policy: ${errors.toString()}`
		);
}

async function assertNoPendingMigrations(
	dataSource: DataSource
): Promise<void> {
	if (await dataSource.showMigrations())
		throw new Error(
			"Refusing to seed: there are pending migrations, start the API once to apply them"
		);
}

function currentYearMonth(): YearMonth {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: SEED_TIME_ZONE,
		year: "numeric",
		month: "numeric"
	}).formatToParts(new Date());
	const valueOf = (type: Intl.DateTimeFormatPartTypes) =>
		Number(parts.find(part => part.type === type)?.value);

	return { year: valueOf("year"), month: valueOf("month") };
}

function shiftMonths({ year, month }: YearMonth, offset: number): YearMonth {
	const monthIndex = year * 12 + month - 1 + offset;

	return { year: Math.floor(monthIndex / 12), month: (monthIndex % 12) + 1 };
}

function isoDate({ year, month }: YearMonth, day: number): string {
	return [year, month, day]
		.map(part => String(part).padStart(2, "0"))
		.join("-");
}

function requireEntry<T>(entries: Map<string, T>, key: string): T {
	const entry = entries.get(key);
	if (!entry) throw new Error(`Seed data references unknown entry "${key}"`);

	return entry;
}

function optionalContactId(
	contacts: Map<string, Contact>,
	name: string | undefined
): string | undefined {
	return name === undefined ? undefined : requireEntry(contacts, name).id;
}

async function seedUsers(
	usersService: UsersService,
	hashingService: HashingService
): Promise<{ created: User[]; skipped: string[] }> {
	const existingEmails = new Set(
		(await usersService.findAll("all")).map(user => user.email)
	);
	const password = await hashingService.hash(SEED_PASSWORD);
	const created: User[] = [];
	const skipped: string[] = [];
	for (const seedUser of SEED_USERS) {
		if (existingEmails.has(seedUser.email)) {
			skipped.push(seedUser.email);
			continue;
		}
		created.push(await usersService.create({ ...seedUser, password }));
	}

	return { created, skipped };
}

async function seedContacts(
	owner: User,
	contactsService: ContactsService
): Promise<Map<string, Contact>> {
	const contacts = new Map<string, Contact>();
	for (const name of SEED_CONTACTS)
		contacts.set(name, await contactsService.create(owner.id, { name }));

	return contacts;
}

async function seedSections(
	context: SeedContext,
	yearMonth: YearMonth
): Promise<void> {
	for (const { defaultContact, ...section } of SEED_SECTIONS)
		await context.services.sections.create(
			context.owner.id,
			yearMonth.year,
			yearMonth.month,
			{
				...section,
				defaultContactId: optionalContactId(
					context.contacts,
					defaultContact
				)
			}
		);
}

async function createPeriod(
	context: SeedContext,
	{ year, month }: YearMonth
): Promise<Period> {
	await context.services.months.create(context.owner.id, year, month);

	return await context.services.periods.findOne(
		context.owner.id,
		year,
		month
	);
}

async function seedRow(
	context: SeedContext,
	period: Period,
	sections: Map<string, Section>,
	row: SeedRow
): Promise<void> {
	const {
		section,
		contact,
		splitContact,
		debtor,
		items = [],
		...fields
	} = row;
	const created = await context.services.transactions.create(period, {
		...fields,
		sectionId: requireEntry(sections, section).id,
		contactId: optionalContactId(context.contacts, contact),
		splitContactId: optionalContactId(context.contacts, splitContact),
		debtor: debtor && {
			contactId: requireEntry(context.contacts, debtor.contact).id,
			amount: debtor.amount,
			sectionId: requireEntry(sections, debtor.section).id
		}
	});
	for (const { day, ...item } of items)
		await context.services.items.create(period.id, created.id, {
			...item,
			date: isoDate(period, day)
		});
}

async function findRowId(
	context: SeedContext,
	period: Period,
	description: string
): Promise<string> {
	const rows = await context.services.transactions.findAllByPeriod(period.id);
	const row = rows.find(candidate => candidate.description === description);
	if (!row)
		throw new Error(
			`Seed month ${isoDate(period, 1)} has no row "${description}"`
		);

	return row.id;
}

async function seedMonthDetail(
	context: SeedContext,
	period: Period,
	month: SeedMonth
): Promise<void> {
	const sections = new Map(
		(await context.services.sections.findAllByPeriod(period.id)).map(
			section => [section.name, section]
		)
	);
	for (const row of month.rows) await seedRow(context, period, sections, row);
	for (const { description, amount, scope } of month.amountChanges)
		await context.services.transactions.update(
			period,
			await findRowId(context, period, description),
			{ amount },
			scope
		);
	for (const { contact, ...adjustment } of month.adjustments)
		await context.services.adjustments.create(
			context.owner.id,
			period.year,
			period.month,
			{
				...adjustment,
				contactId: requireEntry(context.contacts, contact).id
			}
		);
}

async function markPaid(
	context: SeedContext,
	period: Period,
	paid: SeedMonth["paid"]
): Promise<void> {
	if (paid === "none") return;

	const rows = await context.services.transactions.findAllByPeriod(period.id);
	const rowsToPay =
		paid === "all"
			? rows
			: rows.filter(row => paid.includes(row.description));
	for (const row of rowsToPay)
		await context.services.transactions.update(period, row.id, {
			paid: true
		});
}

async function deactivateContacts(context: SeedContext): Promise<void> {
	for (const name of DEACTIVATED_CONTACTS)
		await context.services.contacts.deactivate(
			context.owner.id,
			requireEntry(context.contacts, name).id
		);
}

async function seedFinances(context: SeedContext): Promise<Period[]> {
	context.contacts = await seedContacts(
		context.owner,
		context.services.contacts
	);

	const currentMonth = currentYearMonth();
	const [firstMonth, ...followingMonths] = SEED_MONTHS;
	const firstYearMonth = shiftMonths(currentMonth, firstMonth.offset);
	const firstPeriod = await createPeriod(context, firstYearMonth);
	await seedSections(context, firstYearMonth);
	await seedMonthDetail(context, firstPeriod, firstMonth);

	const periods = [firstPeriod];
	for (const { offset } of followingMonths)
		periods.push(
			await createPeriod(context, shiftMonths(currentMonth, offset))
		);
	for (const [index, month] of followingMonths.entries())
		await seedMonthDetail(context, periods[index + 1], month);
	for (const [index, month] of SEED_MONTHS.entries())
		await markPaid(context, periods[index], month.paid);
	await deactivateContacts(context);

	return periods;
}

const jwtModuleForControllerGuards = JwtModule.register({ global: true });

@Module({
	imports: [
		jwtModuleForControllerGuards,
		TypeOrmModule.forRoot({
			...databaseConfig(),
			migrationsRun: false,
			logging: false
		}),
		UsersModule,
		HashingModule,
		ContactsModule,
		PeriodsModule,
		SectionsModule,
		TransactionsModule,
		MonthsModule,
		AdjustmentsModule
	]
})
class SeedModule {}

async function main(): Promise<void> {
	assertDevelopmentEnvironment();
	assertSeedPasswordIsValid();

	const app = await NestFactory.createApplicationContext(SeedModule, {
		logger: ["fatal", "error", "warn"],
		abortOnError: false
	});
	try {
		await assertNoPendingMigrations(app.get(DataSource));

		const usersService = app.get(UsersService);
		const { created, skipped } = await seedUsers(
			usersService,
			app.get(HashingService)
		);
		const owner = created.find(user => user.email === FINANCES_OWNER_EMAIL);
		const periods = owner
			? await seedFinances({
					owner,
					contacts: new Map(),
					services: {
						contacts: app.get(ContactsService),
						months: app.get(MonthsService),
						periods: app.get(PeriodsService),
						sections: app.get(SectionsService),
						transactions: app.get(TransactionsService),
						items: app.get(TransactionItemsService),
						adjustments: app.get(AdjustmentsService)
					}
				}).catch(async (error: unknown) => {
					await usersService.delete(owner.id);
					throw error;
				})
			: [];

		logger.log(
			JSON.stringify(
				{
					password: SEED_PASSWORD,
					created: created.map(({ email, isAdmin }) => ({
						email,
						isAdmin
					})),
					skipped,
					months: periods.map(period =>
						isoDate(period, 1).slice(0, 7)
					)
				},
				null,
				2
			)
		);
	} finally {
		await app.close();
	}
}

main().catch((error: unknown) => {
	logger.error(
		`seed-dev failed: ${error instanceof Error ? error.message : String(error)}`
	);
	process.exitCode = 1;
});
