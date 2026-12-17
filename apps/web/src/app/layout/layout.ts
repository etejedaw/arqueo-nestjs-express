import {
	ChangeDetectionStrategy,
	Component,
	inject,
	signal
} from "@angular/core";
import { RouterLink, RouterLinkActive, RouterOutlet } from "@angular/router";

import { AuthService } from "../core/services/auth";
import { UiButton, UiToastContainer } from "../shared/ui";
import { PageScroller } from "./page-scroller/page-scroller";
import { SkipLink } from "./skip-link/skip-link";

@Component({
	selector: "app-layout",
	imports: [
		RouterLink,
		RouterLinkActive,
		RouterOutlet,
		UiButton,
		UiToastContainer,
		PageScroller,
		SkipLink
	],
	templateUrl: "./layout.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class Layout {
	private readonly auth = inject(AuthService);

	protected readonly user = this.auth.user;
	protected readonly isLoggingOut = signal(false);

	protected logout() {
		if (this.isLoggingOut()) {
			return;
		}
		this.isLoggingOut.set(true);
		this.auth.logout().subscribe();
	}
}
