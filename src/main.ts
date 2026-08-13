import { ConsoleLogger } from "@nestjs/common";
import { ConfigType } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";

import { AppModule } from "./app.module";
import { configureApp } from "./app.setup";
import appConfig from "./common/config/app.config";

async function bootstrap() {
	const app = await NestFactory.create(AppModule, { bufferLogs: true });

	const config = app.get<ConfigType<typeof appConfig>>(appConfig.KEY);

	app.useLogger(
		new ConsoleLogger({
			prefix: "Arqueo",
			logLevels: config.logLevels,
			colors: config.nodeEnv === "dev"
		})
	);

	configureApp(app);
	app.enableShutdownHooks();

	await app.listen(config.port);
}
void bootstrap();
