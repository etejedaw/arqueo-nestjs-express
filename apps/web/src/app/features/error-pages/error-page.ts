import { DOCUMENT, Location } from "@angular/common";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input
} from "@angular/core";
import { Router, RouterLink } from "@angular/router";

import { UiButton, UiEyebrow } from "../../shared/ui";

const HOME_URL = "/";

@Component({
	selector: "app-error-page",
	imports: [UiEyebrow, RouterLink, UiButton],
	template: `
		<section
			class="relative isolate flex min-h-[70vh] flex-col items-center justify-center px-4 py-16 text-center"
			[attr.aria-labelledby]="headingId()"
		>
			<div
				aria-hidden="true"
				class="absolute top-1/2 left-1/2 -z-10 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand/15 blur-3xl sm:h-96 sm:w-96"
			></div>
			<span
				uiEyebrow
				tone="brand"
				class="inline-flex items-center gap-1.5"
			>
				<span aria-hidden="true" class="material-icons text-sm">{{
					icon()
				}}</span>
				Error {{ code() }}
			</span>
			<p
				aria-hidden="true"
				class="m-0 mt-2 bg-gradient-to-b from-fg via-fg/60 to-fg/5 bg-clip-text font-display text-[7rem] leading-none font-bold tracking-tighter text-transparent tabular-nums select-none sm:text-[11rem]"
			>
				{{ code() }}
			</p>
			<h1
				class="m-0 mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl"
				[id]="headingId()"
			>
				{{ heading() }}
			</h1>
			<p class="m-0 mt-3 max-w-md text-sm text-fg-secondary">
				{{ message() }}
			</p>
			<div
				class="mt-8 flex flex-wrap items-center justify-center gap-[8px]"
			>
				<a uiButton variant="primary" [routerLink]="homeUrl">
					<span aria-hidden="true" class="material-icons text-base"
						>home</span
					>
					Ir al inicio
				</a>
				<button
					uiButton
					variant="ghost"
					type="button"
					(click)="goBack()"
				>
					<span aria-hidden="true" class="material-icons text-base"
						>arrow_back</span
					>
					Volver
				</button>
			</div>
		</section>
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ErrorPage {
	private readonly location = inject(Location);
	private readonly router = inject(Router);
	private readonly document = inject(DOCUMENT);

	readonly code = input.required<string>();
	readonly icon = input.required<string>();
	readonly heading = input.required<string>();
	readonly message = input.required<string>();

	protected readonly homeUrl = HOME_URL;

	protected readonly headingId = computed(
		() => `error-heading-${this.code()}`
	);

	protected goBack() {
		const history = this.document.defaultView?.history;
		if (history && history.length > 1) {
			this.location.back();
		} else {
			this.router.navigateByUrl(HOME_URL);
		}
	}
}
