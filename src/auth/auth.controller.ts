import {
	Body,
	Controller,
	HttpCode,
	HttpStatus,
	Post,
	Req,
	Res
} from "@nestjs/common";
import type { CookieOptions, Request, Response } from "express";

import { Serialize } from "../common/decorators/serialize.decorator";
import { AuthService } from "./auth.service";
import { LoginUserDto } from "./dto/login-user.dto";
import { AuthTokens } from "./interfaces/auth-tokens.interface";
import { LoginResponse } from "./responses/login.response";
import { InvalidRefreshTokenError } from "./sessions/sessions.errors";

const REFRESH_TOKEN_COOKIE = "refresh_token";

const REFRESH_TOKEN_COOKIE_OPTIONS: CookieOptions = {
	httpOnly: true,
	secure: true,
	sameSite: "strict",
	path: "/v1/auth"
};

@Controller("auth")
export class AuthController {
	constructor(private readonly authService: AuthService) {}

	@Serialize(LoginResponse)
	@HttpCode(HttpStatus.OK)
	@Post("login")
	async login(
		@Body() loginUserDto: LoginUserDto,
		@Res({ passthrough: true }) response: Response
	): Promise<LoginResponse> {
		const tokens = await this.authService.login(loginUserDto);
		return this.sendTokens(response, tokens);
	}

	@Serialize(LoginResponse)
	@HttpCode(HttpStatus.OK)
	@Post("refresh")
	async refresh(
		@Req() request: Request,
		@Res({ passthrough: true }) response: Response
	): Promise<LoginResponse> {
		try {
			const tokens = await this.authService.refresh(
				this.readRefreshToken(request)
			);
			return this.sendTokens(response, tokens);
		} catch (error) {
			if (error instanceof InvalidRefreshTokenError)
				this.clearRefreshToken(response);
			throw error;
		}
	}

	@HttpCode(HttpStatus.NO_CONTENT)
	@Post("logout")
	async logout(
		@Req() request: Request,
		@Res({ passthrough: true }) response: Response
	): Promise<void> {
		await this.authService.logout(this.readRefreshToken(request));
		this.clearRefreshToken(response);
	}

	private sendTokens(response: Response, tokens: AuthTokens): LoginResponse {
		response.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken.token, {
			...REFRESH_TOKEN_COOKIE_OPTIONS,
			expires: tokens.refreshToken.expiresAt
		});
		return { accessToken: tokens.accessToken };
	}

	private clearRefreshToken(response: Response): void {
		response.clearCookie(
			REFRESH_TOKEN_COOKIE,
			REFRESH_TOKEN_COOKIE_OPTIONS
		);
	}

	private readRefreshToken(request: Request): string | undefined {
		const cookies = request.cookies as Record<string, unknown> | undefined;
		const refreshToken = cookies?.[REFRESH_TOKEN_COOKIE];

		return typeof refreshToken === "string" && refreshToken !== ""
			? refreshToken
			: undefined;
	}
}
