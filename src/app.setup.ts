import {
	ClassSerializerInterceptor,
	HttpStatus,
	INestApplication,
	VersioningType
} from "@nestjs/common";
import { ConfigType } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import cookieParser from "cookie-parser";
import helmet from "helmet";

import corsConfig from "./common/config/cors.config";
import { ExplicitParamsValidationPipe } from "./common/pipes/explicit-params-validation.pipe";

export function configureApp(app: INestApplication): void {
	const cors = app.get<ConfigType<typeof corsConfig>>(corsConfig.KEY);

	app.use(helmet());
	app.use(cookieParser());
	app.enableCors(cors);
	app.setGlobalPrefix("api");
	app.enableVersioning({ type: VersioningType.URI, defaultVersion: "1" });

	app.useGlobalPipes(
		new ExplicitParamsValidationPipe({
			whitelist: true,
			forbidNonWhitelisted: true,
			transform: true,
			errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY
		})
	);
	app.useGlobalInterceptors(
		new ClassSerializerInterceptor(app.get(Reflector), {
			excludeExtraneousValues: true
		})
	);
}
