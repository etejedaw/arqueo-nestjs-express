import {
	Body,
	Controller,
	Get,
	HttpCode,
	HttpStatus,
	Patch,
	UnauthorizedException
} from "@nestjs/common";

import { Auth } from "../auth/decorators/auth.decorator";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import { Serialize } from "../common/decorators/serialize.decorator";
import { ChangePasswordDto } from "./dto/change-password.dto";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { UserResponse } from "./responses/user.response";
import { UserNotFoundError } from "./users.errors";
import { UsersService } from "./users.service";

@Controller("users")
export class UsersController {
	constructor(private readonly usersService: UsersService) {}

	@Auth("profile:read")
	@Serialize(UserResponse)
	@Get("me")
	getMe(@CurrentUser() user: AuthUser): AuthUser {
		return user;
	}

	@Auth("profile:update")
	@Serialize(UserResponse)
	@Patch("me")
	async updateMe(
		@CurrentUser() user: AuthUser,
		@Body() updateProfileDto: UpdateProfileDto
	): Promise<AuthUser> {
		const updated = await this.asSessionUser(() =>
			this.usersService.update(user.id, updateProfileDto)
		);
		return {
			id: updated.id,
			name: updated.name,
			email: updated.email,
			isAdmin: updated.isAdmin,
			role: user.role
		};
	}

	@Auth()
	@HttpCode(HttpStatus.NO_CONTENT)
	@Patch("me/password")
	async changePassword(
		@CurrentUser() user: AuthUser,
		@Body() changePasswordDto: ChangePasswordDto
	): Promise<void> {
		await this.asSessionUser(() =>
			this.usersService.changePassword(user.id, changePasswordDto)
		);
	}

	private async asSessionUser<T>(operation: () => Promise<T>): Promise<T> {
		try {
			return await operation();
		} catch (error) {
			if (error instanceof UserNotFoundError)
				throw new UnauthorizedException();
			throw error;
		}
	}
}
