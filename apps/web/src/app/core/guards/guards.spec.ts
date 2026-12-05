import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
	type ActivatedRouteSnapshot,
	type CanActivateFn,
	provideRouter,
	Router,
	type RouterStateSnapshot,
	UrlTree
} from "@angular/router";

import { AuthService } from "../services/auth";
import { authGuard } from "./auth.guard";
import { guestGuard } from "./guest.guard";

describe("route guards", () => {
	const isLoggedIn = signal(false);

	beforeEach(() => {
		isLoggedIn.set(false);
		TestBed.configureTestingModule({
			providers: [
				provideRouter([]),
				{ provide: AuthService, useValue: { isLoggedIn } }
			]
		});
	});

	function run(guard: CanActivateFn, url = "/") {
		return TestBed.runInInjectionContext(() =>
			guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot)
		);
	}

	function urlOf(result: unknown): string {
		expect(result).toBeInstanceOf(UrlTree);
		return TestBed.inject(Router).serializeUrl(result as UrlTree);
	}

	describe("authGuard", () => {
		it("lets a signed in user through", () => {
			isLoggedIn.set(true);

			expect(run(authGuard, "/403")).toBe(true);
		});

		it("sends a guest to login keeping the requested url as returnUrl", () => {
			expect(urlOf(run(authGuard, "/403?from=home"))).toBe(
				"/login?returnUrl=%2F403%3Ffrom%3Dhome"
			);
		});
	});

	describe("guestGuard", () => {
		it("lets a guest see the login page", () => {
			expect(run(guestGuard, "/login")).toBe(true);
		});

		it("sends a signed in user to the home page", () => {
			isLoggedIn.set(true);

			expect(urlOf(run(guestGuard, "/login"))).toBe("/");
		});
	});
});
