import { MigrationInterface } from "typeorm";

import { CreateUsersTable1789444724360 } from "./1789444724360-CreateUsersTable";
import { CreateBudgetTables1797805436196 } from "./1797805436196-CreateBudgetTables";

export const migrations: (new () => MigrationInterface)[] = [
	CreateUsersTable1789444724360,
	CreateBudgetTables1797805436196
];
