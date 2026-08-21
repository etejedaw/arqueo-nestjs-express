import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_FILTER } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";

import { sessionsConfig } from "../../common/config/auth.config";
import { RefreshToken } from "./entities/refresh-token.entity";
import { SessionsErrorsFilter } from "./sessions.errors";
import { SessionsService } from "./sessions.service";

@Module({
	imports: [
		TypeOrmModule.forFeature([RefreshToken]),
		ConfigModule.forFeature(sessionsConfig)
	],
	providers: [
		SessionsService,
		{ provide: APP_FILTER, useClass: SessionsErrorsFilter }
	],
	exports: [SessionsService]
})
export class SessionsModule {}
