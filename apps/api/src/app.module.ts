import {
	ClassSerializerInterceptor,
	MiddlewareConsumer,
	Module,
	NestModule
} from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import {
	APP_FILTER,
	APP_GUARD,
	APP_INTERCEPTOR,
	APP_PIPE,
	Reflector
} from "@nestjs/core";
import { ScheduleModule } from "@nestjs/schedule";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { TypeOrmModule } from "@nestjs/typeorm";

import { AdjustmentsModule } from "./adjustments/adjustments.module";
import { AdminModule } from "./admin/admin.module";
import { AuthModule } from "./auth/auth.module";
import appConfig from "./common/config/app.config";
import authConfig from "./common/config/auth.config";
import corsConfig from "./common/config/cors.config";
import databaseConfig from "./common/config/database.config";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";
import { JsonContentTypeMiddleware } from "./common/middleware/json-content-type.middleware";
import { RequestValidationPipe } from "./common/pipes/request-validation.pipe";
import { ContactSummariesModule } from "./contact-summaries/contact-summaries.module";
import { ContactsModule } from "./contacts/contacts.module";
import { MonthsModule } from "./months/months.module";
import { PeriodsModule } from "./periods/periods.module";
import { SectionsModule } from "./sections/sections.module";
import { TransactionsModule } from "./transactions/transactions.module";
import { UsersModule } from "./users/users.module";

@Module({
	imports: [
		ConfigModule.forRoot({
			load: [appConfig, authConfig, corsConfig, databaseConfig]
		}),
		ScheduleModule.forRoot(),
		ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
		TypeOrmModule.forRootAsync(databaseConfig.asProvider()),
		UsersModule,
		AuthModule,
		AdminModule,
		PeriodsModule,
		SectionsModule,
		TransactionsModule,
		MonthsModule,
		ContactsModule,
		ContactSummariesModule,
		AdjustmentsModule
	],
	controllers: [],
	providers: [
		{ provide: APP_FILTER, useClass: AllExceptionsFilter },
		{ provide: APP_GUARD, useClass: ThrottlerGuard },
		{ provide: APP_PIPE, useClass: RequestValidationPipe },
		{
			provide: APP_INTERCEPTOR,
			inject: [Reflector],
			useFactory: (reflector: Reflector) =>
				new ClassSerializerInterceptor(reflector, {
					excludeExtraneousValues: true
				})
		}
	]
})
export class AppModule implements NestModule {
	configure(consumer: MiddlewareConsumer): void {
		consumer.apply(JsonContentTypeMiddleware).forRoutes("*path");
	}
}
