import { registerAs } from "@nestjs/config";
import { JwtModuleOptions } from "@nestjs/jwt";
import { Expose, plainToInstance, Type } from "class-transformer";
import {
	IsInt,
	IsNotEmpty,
	IsString,
	Matches,
	Min,
	validateSync
} from "class-validator";

type ExpiresIn = NonNullable<JwtModuleOptions["signOptions"]>["expiresIn"];

const EXPIRES_IN = /^\d+(?:ms|s|m|h|d|w|y)?$/;

const MS_PER_DAY = 86_400_000;

class AuthConfig {
	@Expose()
	@IsString()
	@IsNotEmpty()
	JWT_ACCESS_SECRET = "arqueo-dev-access-secret";

	@Expose()
	@Matches(EXPIRES_IN)
	JWT_ACCESS_EXPIRES_IN = "15m";
}

class SessionsConfig {
	@Expose()
	@IsInt()
	@Min(1)
	@Type(() => Number)
	REFRESH_TOKEN_EXPIRES_IN_DAYS = 7;
}

export const sessionsConfig = registerAs("sessions", () => {
	const config = plainToInstance(SessionsConfig, process.env, {
		excludeExtraneousValues: true,
		exposeDefaultValues: true
	});

	const errors = validateSync(config);
	if (errors.length > 0)
		throw new Error(`Invalid sessions env config: ${errors.toString()}`);

	return {
		refreshTokenLifetimeMs:
			config.REFRESH_TOKEN_EXPIRES_IN_DAYS * MS_PER_DAY
	};
});

export default registerAs("auth", (): JwtModuleOptions => {
	const authConfig = plainToInstance(AuthConfig, process.env, {
		excludeExtraneousValues: true,
		exposeDefaultValues: true
	});

	const errors = validateSync(authConfig);
	if (errors.length > 0)
		throw new Error(`Invalid auth env config: ${errors.toString()}`);

	return {
		secret: authConfig.JWT_ACCESS_SECRET,
		signOptions: {
			expiresIn: authConfig.JWT_ACCESS_EXPIRES_IN as ExpiresIn
		}
	};
});
