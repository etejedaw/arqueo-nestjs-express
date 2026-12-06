import { ChangeDetectionStrategy, Component, input } from "@angular/core";

@Component({
	selector: "ui-empty-state",
	template: `
		<section
			class="flex flex-col items-center px-4 py-12 text-center"
			[attr.aria-label]="heading()"
		>
			<div
				aria-hidden="true"
				class="relative mb-5 flex h-28 w-28 items-center justify-center rounded-full bg-brand/8 ring-1 ring-brand/15"
			>
				<div
					class="absolute inset-2 rounded-full bg-gradient-to-br from-brand/20 to-brand/5 blur-md"
				></div>
				<span
					class="material-icons relative text-[3.5rem] text-brand"
					>{{ icon() }}</span
				>
			</div>
			<h2 class="m-0 mb-1.5 font-display text-lg font-semibold text-fg">
				{{ heading() }}
			</h2>
			@if (hint()) {
				<p
					class="m-0 mb-5 max-w-md text-sm leading-relaxed text-fg-secondary"
				>
					{{ hint() }}
				</p>
			}
			<ng-content />
		</section>
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class UiEmptyState {
	readonly icon = input.required<string>();
	readonly heading = input.required<string>();
	readonly hint = input("");
}
