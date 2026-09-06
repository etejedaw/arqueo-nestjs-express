import { User } from "../../users/entities/user.entity";
import type { Role } from "../types/role.type";

export interface AuthUser extends Pick<
	User,
	"id" | "name" | "email" | "isAdmin"
> {
	role: Role;
}
