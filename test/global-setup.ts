import { DataSource, DataSourceOptions } from "typeorm";

import databaseConfig from "../src/common/config/database.config";
import { applyTestEnv } from "./helpers/test-env.helper";

export default async function globalSetup(): Promise<void> {
	applyTestEnv();

	const dataSource = new DataSource(databaseConfig() as DataSourceOptions);

	await dataSource.initialize();
	try {
		await dataSource.runMigrations();
	} finally {
		await dataSource.destroy();
	}
}
