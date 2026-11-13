import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { InjectRepository } from "@nestjs/typeorm";
import { LessThan, Repository } from "typeorm";

import { RefreshToken } from "./entities/refresh-token.entity";

const EXPIRATION_SAFETY_MARGIN_MS = 60_000;

@Injectable()
export class ExpiredSessionsCleanupService {
	private readonly logger = new Logger(ExpiredSessionsCleanupService.name);

	constructor(
		@InjectRepository(RefreshToken)
		private readonly refreshTokensRepository: Repository<RefreshToken>
	) {}

	@Cron(CronExpression.EVERY_DAY_AT_3AM)
	async deleteExpiredRefreshTokens(): Promise<void> {
		const { affected } = await this.refreshTokensRepository.delete({
			expiresAt: LessThan(
				new Date(Date.now() - EXPIRATION_SAFETY_MARGIN_MS)
			)
		});

		this.logger.log(`Deleted ${affected ?? 0} expired refresh tokens`);
	}
}
