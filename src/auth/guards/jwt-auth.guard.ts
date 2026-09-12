import {
	CanActivate,
	ExecutionContext,
	Injectable,
	UnauthorizedException
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { isUUID } from "class-validator";
import { Request } from "express";

import { User } from "../../users/entities/user.entity";
import { UserNotFoundError } from "../../users/users.errors";
import { UsersService } from "../../users/users.service";
import { roleOf } from "../auth.permissions";
import { AuthUser } from "../interfaces/auth-user.interface";
import { AuthenticatedRequest } from "../interfaces/authenticated-request.interface";
import { VerifiedJwtPayload } from "../interfaces/verified-jwt-payload.interface";

@Injectable()
export class JwtAuthGuard implements CanActivate {
	constructor(
		private readonly jwtService: JwtService,
		private readonly usersService: UsersService
	) {}

	async canActivate(context: ExecutionContext): Promise<boolean> {
		const request = context
			.switchToHttp()
			.getRequest<AuthenticatedRequest>();

		const token = this.extractToken(request);
		if (!token) throw new UnauthorizedException();

		const payload = await this.verify(token);
		const user = await this.findUser(payload.sub);
		if (this.isIssuedBeforePasswordChange(payload.iat, user))
			throw new UnauthorizedException();

		request.user = this.toAuthUser(user);

		return true;
	}

	private extractToken(request: Request): string | undefined {
		const [type, token, ...rest] =
			request.headers.authorization?.split(" ") ?? [];
		return type === "Bearer" && rest.length === 0 ? token : undefined;
	}

	private async verify(token: string): Promise<VerifiedJwtPayload> {
		const payload = await this.jwtService
			.verifyAsync<VerifiedJwtPayload>(token)
			.catch(() => {
				throw new UnauthorizedException();
			});
		if (!isUUID(payload.sub)) throw new UnauthorizedException();

		return payload;
	}

	private async findUser(id: string): Promise<User> {
		try {
			return await this.usersService.findById(id, "active");
		} catch (error) {
			if (error instanceof UserNotFoundError)
				throw new UnauthorizedException();
			throw error;
		}
	}

	private toAuthUser(user: User): AuthUser {
		return {
			id: user.id,
			name: user.name,
			email: user.email,
			isAdmin: user.isAdmin,
			role: roleOf(user)
		};
	}

	private isIssuedBeforePasswordChange(
		issuedAtSeconds: number,
		user: User
	): boolean {
		if (!user.passwordChangedAt) return false;

		const passwordChangedAtSeconds = Math.floor(
			user.passwordChangedAt.getTime() / 1000
		);
		return issuedAtSeconds < passwordChangedAtSeconds;
	}
}
