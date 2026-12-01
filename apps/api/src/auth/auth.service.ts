import { Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";

import { HashingService } from "../common/hashing/hashing.service";
import { UserNotFoundError } from "../users/users.errors";
import { UsersService } from "../users/users.service";
import { InvalidCredentialsError } from "./auth.errors";
import { LoginUserDto } from "./dto/login-user.dto";
import { AuthTokens } from "./interfaces/auth-tokens.interface";
import { JwtPayload } from "./interfaces/jwt-payload.interface";
import { InvalidRefreshTokenError } from "./sessions/sessions.errors";
import { SessionsService } from "./sessions/sessions.service";

@Injectable()
export class AuthService {
	constructor(
		private readonly usersService: UsersService,
		private readonly hashingService: HashingService,
		private readonly jwtService: JwtService,
		private readonly sessionsService: SessionsService
	) {}

	async login(loginUserDto: LoginUserDto): Promise<AuthTokens> {
		const user = await this.usersService.findByEmail(loginUserDto.email);
		if (!user) throw new InvalidCredentialsError();

		const matchPassword = await this.hashingService.verify(
			loginUserDto.password,
			user.password
		);
		if (!matchPassword) throw new InvalidCredentialsError();

		return {
			accessToken: await this.signAccessToken(user.id),
			refreshToken: await this.sessionsService.create(user.id)
		};
	}

	async refresh(refreshToken: string | undefined): Promise<AuthTokens> {
		if (!refreshToken) throw new InvalidRefreshTokenError();

		const ownerId = await this.sessionsService.findOwnerId(refreshToken);
		if (!ownerId || !(await this.isActiveUser(ownerId)))
			throw new InvalidRefreshTokenError();

		const rotated = await this.sessionsService.rotate(refreshToken);

		return {
			accessToken: await this.signAccessToken(rotated.userId),
			refreshToken: rotated.replacement
		};
	}

	async logout(refreshToken: string | undefined): Promise<void> {
		if (refreshToken) await this.sessionsService.revoke(refreshToken);
	}

	private async signAccessToken(userId: string): Promise<string> {
		const payload: JwtPayload = { sub: userId };
		return await this.jwtService.signAsync(payload);
	}

	private async isActiveUser(userId: string): Promise<boolean> {
		try {
			await this.usersService.findById(userId, "active");
			return true;
		} catch (error) {
			if (error instanceof UserNotFoundError) return false;
			throw error;
		}
	}
}
