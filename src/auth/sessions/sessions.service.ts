import { Inject, Injectable } from "@nestjs/common";
import type { ConfigType } from "@nestjs/config";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, Repository } from "typeorm";

import { sessionsConfig } from "../../common/config/auth.config";
import { RefreshToken } from "./entities/refresh-token.entity";
import {
	generateRefreshToken,
	hashRefreshToken,
	isExpired,
	isWithinReuseGracePeriod,
	refreshTokenExpiresAt
} from "./helpers/refresh-token.helper";
import { IssuedRefreshToken } from "./interfaces/issued-refresh-token.interface";
import { RotatedRefreshToken } from "./interfaces/rotated-refresh-token.interface";
import {
	InvalidRefreshTokenError,
	RefreshTokenAlreadyRotatedError
} from "./sessions.errors";

@Injectable()
export class SessionsService {
	private readonly writeLock = { mode: "pessimistic_write" } as const;

	constructor(
		@InjectRepository(RefreshToken)
		private readonly refreshTokensRepository: Repository<RefreshToken>,
		@Inject(sessionsConfig.KEY)
		private readonly config: ConfigType<typeof sessionsConfig>
	) {}

	async create(userId: string): Promise<IssuedRefreshToken> {
		return await this.insert(
			this.refreshTokensRepository.manager,
			userId,
			new Date()
		);
	}

	async findOwnerId(token: string): Promise<string | null> {
		const refreshToken = await this.refreshTokensRepository.findOneBy({
			tokenHash: hashRefreshToken(token)
		});

		return refreshToken?.userId ?? null;
	}

	async rotate(token: string): Promise<RotatedRefreshToken> {
		const tokenHash = hashRefreshToken(token);
		const now = new Date();

		const rotated = await this.refreshTokensRepository.manager.transaction(
			async manager => await this.rotateLocked(manager, tokenHash, now)
		);
		if (!rotated) throw new InvalidRefreshTokenError();

		return rotated;
	}

	async revoke(token: string): Promise<void> {
		await this.refreshTokensRepository.delete({
			tokenHash: hashRefreshToken(token)
		});
	}

	private async rotateLocked(
		manager: EntityManager,
		tokenHash: string,
		now: Date
	): Promise<RotatedRefreshToken | null> {
		const refreshToken = await manager.findOne(RefreshToken, {
			where: { tokenHash },
			lock: this.writeLock
		});
		if (!refreshToken || isExpired(refreshToken.expiresAt, now))
			return null;
		if (refreshToken.rotatedAt)
			return await this.rejectReuse(
				manager,
				refreshToken.userId,
				refreshToken.rotatedAt,
				now
			);

		await manager.update(RefreshToken, refreshToken.id, { rotatedAt: now });
		const replacement = await this.insert(
			manager,
			refreshToken.userId,
			now
		);

		return { userId: refreshToken.userId, replacement };
	}

	private async rejectReuse(
		manager: EntityManager,
		userId: string,
		rotatedAt: Date,
		now: Date
	): Promise<null> {
		if (isWithinReuseGracePeriod(rotatedAt, now))
			throw new RefreshTokenAlreadyRotatedError();

		await manager.delete(RefreshToken, { userId });

		return null;
	}

	private async insert(
		manager: EntityManager,
		userId: string,
		issuedAt: Date
	): Promise<IssuedRefreshToken> {
		const token = generateRefreshToken();
		const expiresAt = refreshTokenExpiresAt(
			issuedAt,
			this.config.refreshTokenLifetimeMs
		);

		await manager.insert(RefreshToken, {
			userId,
			tokenHash: hashRefreshToken(token),
			expiresAt
		});

		return { token, expiresAt };
	}
}
