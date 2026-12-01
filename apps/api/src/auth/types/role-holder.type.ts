import type { AuthUser } from "../interfaces/auth-user.interface";

export type RoleHolder = Pick<AuthUser, "isAdmin">;
