import { inject } from "@angular/core";
import { type CanActivateFn, Router } from "@angular/router";

import { AuthService } from "../services/auth";

export const guestGuard: CanActivateFn = () => {
	const auth = inject(AuthService);
	const router = inject(Router);
	return auth.isLoggedIn() ? router.createUrlTree(["/"]) : true;
};
