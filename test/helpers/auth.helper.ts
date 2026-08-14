import { JwtService } from "@nestjs/jwt";

import { User } from "../../src/users/entities/user.entity";
import { testApp } from "./app.helper";
import { createUser } from "./factories.helper";

export function bearer(accessToken: string): string {
	return `Bearer ${accessToken}`;
}

interface AccessTokenOptions {
	expiresIn?: number;
	secret?: string;
}

export async function signAccessToken(
	userId: string,
	{ expiresIn, secret }: AccessTokenOptions = {}
): Promise<string> {
	return await testApp()
		.get(JwtService)
		.signAsync(
			{ sub: userId },
			{
				...(expiresIn === undefined ? {} : { expiresIn }),
				...(secret === undefined ? {} : { secret })
			}
		);
}

export async function createUserWithSession(
	overrides: Partial<User> = {}
): Promise<{ user: User; authorization: string }> {
	const user = await createUser(overrides);

	return { user, authorization: bearer(await signAccessToken(user.id)) };
}
