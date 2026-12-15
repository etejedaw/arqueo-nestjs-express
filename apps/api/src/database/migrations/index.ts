import { MigrationInterface } from "typeorm";

import { CreateUsersTable1789444724360 } from "./1789444724360-CreateUsersTable";
import { CreateBudgetTables1797805436196 } from "./1797805436196-CreateBudgetTables";
import { CreateRefreshTokensTable1797818558903 } from "./1797818558903-CreateRefreshTokensTable";
import { AddPasswordChangedAtToUsers1797882748188 } from "./1797882748188-AddPasswordChangedAtToUsers";
import { AddRecurringByDefaultToSections1798232054744 } from "./1798232054744-AddRecurringByDefaultToSections";
import { CreateTransactionSeries1798232426526 } from "./1798232426526-CreateTransactionSeries";
import { AddContacts1798275353673 } from "./1798275353673-AddContacts";

export const migrations: (new () => MigrationInterface)[] = [
	CreateUsersTable1789444724360,
	CreateBudgetTables1797805436196,
	CreateRefreshTokensTable1797818558903,
	AddPasswordChangedAtToUsers1797882748188,
	AddRecurringByDefaultToSections1798232054744,
	CreateTransactionSeries1798232426526,
	AddContacts1798275353673
];
