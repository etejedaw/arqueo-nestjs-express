import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";

import { InvalidCredentialsError } from "../../src/auth/auth.errors";
import { AuthService } from "../../src/auth/auth.service";
import { InvalidRefreshTokenError } from "../../src/auth/sessions/sessions.errors";
import { SessionsService } from "../../src/auth/sessions/sessions.service";
import { HashingService } from "../../src/common/hashing/hashing.service";
import { User } from "../../src/users/entities/user.entity";
import { UserNotFoundError } from "../../src/users/users.errors";
import { UsersService } from "../../src/users/users.service";

const USER_ID = "3f1c2a9e-6b1d-4c3e-9a7f-2d5e8b0c4a11";
const TIMESTAMP = new Date("2026-09-01T12:00:00.000Z");
const HASHED_PASSWORD = "$2b$12$hashed";
const ACCESS_TOKEN = "header.payload.signature";
const REFRESH_TOKEN = "current-refresh-token";
const ISSUED_REFRESH_TOKEN = {
	token: "issued-refresh-token",
	expiresAt: new Date("2026-09-08T12:00:00.000Z")
};

const CREDENTIALS = {
	email: "ada@arqueo.local",
	password: "correct horse battery staple"
};

function buildUser(overrides: Partial<User> = {}): User {
	return Object.assign(new User(), {
		id: USER_ID,
		name: "Ada Lovelace",
		email: "ada@arqueo.local",
		password: "hashed-password",
		isAdmin: false,
		createdAt: TIMESTAMP,
		updatedAt: TIMESTAMP,
		deletedAt: null,
		...overrides
	});
}

describe("AuthService", () => {
	let service: AuthService;
	let usersService: { findByEmail: jest.Mock; findById: jest.Mock };
	let hashingService: { hash: jest.Mock; verify: jest.Mock };
	let jwtService: { signAsync: jest.Mock };
	let sessionsService: {
		create: jest.Mock;
		findOwnerId: jest.Mock;
		rotate: jest.Mock;
		revoke: jest.Mock;
	};

	beforeEach(async () => {
		usersService = { findByEmail: jest.fn(), findById: jest.fn() };
		hashingService = {
			hash: jest.fn().mockResolvedValue(HASHED_PASSWORD),
			verify: jest.fn()
		};
		jwtService = { signAsync: jest.fn().mockResolvedValue(ACCESS_TOKEN) };
		sessionsService = {
			create: jest.fn().mockResolvedValue(ISSUED_REFRESH_TOKEN),
			findOwnerId: jest.fn(),
			rotate: jest.fn(),
			revoke: jest.fn()
		};

		const moduleRef = await Test.createTestingModule({
			providers: [
				AuthService,
				{ provide: UsersService, useValue: usersService },
				{ provide: HashingService, useValue: hashingService },
				{ provide: JwtService, useValue: jwtService },
				{ provide: SessionsService, useValue: sessionsService }
			]
		}).compile();

		service = moduleRef.get(AuthService);
	});

	describe("login", () => {
		it("returns the access token and a new refresh token when the credentials are valid", async () => {
			usersService.findByEmail.mockResolvedValue(buildUser());
			hashingService.verify.mockResolvedValue(true);

			await expect(service.login(CREDENTIALS)).resolves.toEqual({
				accessToken: ACCESS_TOKEN,
				refreshToken: ISSUED_REFRESH_TOKEN
			});
			expect(usersService.findByEmail).toHaveBeenCalledWith(
				CREDENTIALS.email
			);
			expect(sessionsService.create).toHaveBeenCalledWith(USER_ID);
		});

		it("signs the token with the user id as the subject", async () => {
			usersService.findByEmail.mockResolvedValue(buildUser());
			hashingService.verify.mockResolvedValue(true);

			await service.login(CREDENTIALS);

			expect(jwtService.signAsync).toHaveBeenCalledWith({ sub: USER_ID });
		});

		it("compares the given password against the stored hash", async () => {
			const user = buildUser();
			usersService.findByEmail.mockResolvedValue(user);
			hashingService.verify.mockResolvedValue(true);

			await service.login(CREDENTIALS);

			expect(hashingService.verify).toHaveBeenCalledWith(
				CREDENTIALS.password,
				user.password
			);
		});

		it("throws InvalidCredentialsError when the password does not match", async () => {
			usersService.findByEmail.mockResolvedValue(buildUser());
			hashingService.verify.mockResolvedValue(false);

			await expect(service.login(CREDENTIALS)).rejects.toBeInstanceOf(
				InvalidCredentialsError
			);
			expect(jwtService.signAsync).not.toHaveBeenCalled();
			expect(sessionsService.create).not.toHaveBeenCalled();
		});

		it("throws InvalidCredentialsError when no user has that email", async () => {
			usersService.findByEmail.mockResolvedValue(null);

			await expect(service.login(CREDENTIALS)).rejects.toBeInstanceOf(
				InvalidCredentialsError
			);
			expect(hashingService.verify).not.toHaveBeenCalled();
			expect(jwtService.signAsync).not.toHaveBeenCalled();
		});

		it("rethrows an unexpected error from the users service untouched", async () => {
			const error = new Error("connection lost");
			usersService.findByEmail.mockRejectedValue(error);

			await expect(service.login(CREDENTIALS)).rejects.toBe(error);
		});
	});

	describe("refresh", () => {
		beforeEach(() => {
			sessionsService.findOwnerId.mockResolvedValue(USER_ID);
			usersService.findById.mockResolvedValue(buildUser());
			sessionsService.rotate.mockResolvedValue({
				userId: USER_ID,
				replacement: ISSUED_REFRESH_TOKEN
			});
		});

		it("rotates the token and signs a new access token for its owner", async () => {
			await expect(service.refresh(REFRESH_TOKEN)).resolves.toEqual({
				accessToken: ACCESS_TOKEN,
				refreshToken: ISSUED_REFRESH_TOKEN
			});
			expect(usersService.findById).toHaveBeenCalledWith(
				USER_ID,
				"active"
			);
			expect(sessionsService.rotate).toHaveBeenCalledWith(REFRESH_TOKEN);
			expect(jwtService.signAsync).toHaveBeenCalledWith({ sub: USER_ID });
		});

		it("throws InvalidRefreshTokenError without a token", async () => {
			await expect(service.refresh(undefined)).rejects.toBeInstanceOf(
				InvalidRefreshTokenError
			);
			expect(sessionsService.findOwnerId).not.toHaveBeenCalled();
		});

		it("throws InvalidRefreshTokenError when the token has no owner", async () => {
			sessionsService.findOwnerId.mockResolvedValue(null);

			await expect(service.refresh(REFRESH_TOKEN)).rejects.toBeInstanceOf(
				InvalidRefreshTokenError
			);
			expect(sessionsService.rotate).not.toHaveBeenCalled();
		});

		it("throws InvalidRefreshTokenError without rotating when the owner is not active", async () => {
			usersService.findById.mockRejectedValue(
				new UserNotFoundError(USER_ID)
			);

			await expect(service.refresh(REFRESH_TOKEN)).rejects.toBeInstanceOf(
				InvalidRefreshTokenError
			);
			expect(sessionsService.rotate).not.toHaveBeenCalled();
			expect(jwtService.signAsync).not.toHaveBeenCalled();
		});

		it("rethrows an unexpected error from the users service untouched", async () => {
			const error = new Error("connection lost");
			usersService.findById.mockRejectedValue(error);

			await expect(service.refresh(REFRESH_TOKEN)).rejects.toBe(error);
		});
	});

	describe("logout", () => {
		it("revokes the given token", async () => {
			await service.logout(REFRESH_TOKEN);

			expect(sessionsService.revoke).toHaveBeenCalledWith(REFRESH_TOKEN);
		});

		it("does nothing without a token", async () => {
			await service.logout(undefined);

			expect(sessionsService.revoke).not.toHaveBeenCalled();
		});
	});
});
