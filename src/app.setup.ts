import { INestApplication, VersioningType } from "@nestjs/common";
import { ConfigType } from "@nestjs/config";
import cookieParser from "cookie-parser";
import helmet from "helmet";

import corsConfig from "./common/config/cors.config";

export function configureApp(app: INestApplication): void {
	const cors = app.get<ConfigType<typeof corsConfig>>(corsConfig.KEY);

	app.use(helmet());
	app.use(cookieParser());
	app.enableCors(cors);
	app.enableVersioning({ type: VersioningType.URI, defaultVersion: "1" });
}
