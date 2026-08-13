import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { getStorageToken, ThrottlerStorage } from "@nestjs/throttler";
import request from "supertest";
import { App } from "supertest/types";
import { DataSource } from "typeorm";

import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/app.setup";
import { truncateAllTables } from "./database.helper";

let currentApp: INestApplication<App> | undefined;

const unlimitedThrottlerStorage: ThrottlerStorage = {
	increment: () =>
		Promise.resolve({
			totalHits: 1,
			timeToExpire: 0,
			isBlocked: false,
			timeToBlockExpire: 0
		})
};

export async function createTestApp(): Promise<INestApplication<App>> {
	const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
		.overrideProvider(getStorageToken())
		.useValue(unlimitedThrottlerStorage)
		.compile();

	const app = moduleRef.createNestApplication<INestApplication<App>>({
		logger: false
	});
	configureApp(app);
	await app.init();

	return app;
}

export function useTestApp(): void {
	beforeAll(async () => {
		currentApp = await createTestApp();
	});

	beforeEach(async () => {
		await truncateAllTables(testApp().get(DataSource));
	});

	afterAll(async () => {
		await currentApp?.close();
		currentApp = undefined;
	});
}

export function testApp(): INestApplication<App> {
	if (!currentApp)
		throw new Error("Call useTestApp() at the top of the test file");

	return currentApp;
}

export function api() {
	return request(testApp().getHttpServer());
}
