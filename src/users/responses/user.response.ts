import { Expose } from "class-transformer";

import type { AuthUser } from "../../auth/interfaces/auth-user.interface";

export class UserResponse {
	@Expose() readonly id: string;
	@Expose() readonly name: string;
	@Expose() readonly email: string;
	@Expose() readonly role: AuthUser["role"];
}
