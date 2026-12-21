import { ChangeDetectionStrategy, Component, input } from "@angular/core";

let nextGroupId = 0;

@Component({
	selector: "app-summary-group",
	template: `
		<section
			class="overflow-hidden rounded-card border border-line bg-surface shadow-card"
			[attr.aria-labelledby]="headingId"
		>
			<header class="flex items-start gap-3 px-4 py-3.5">
				<div class="min-w-0 flex-1">
					<h2
						class="m-0 text-lead leading-tight font-semibold"
						[id]="headingId"
					>
						{{ heading() }}
					</h2>
					<p class="m-0 mt-1 text-xs text-fg-muted">{{ hint() }}</p>
				</div>
				<p
					class="m-0 font-display text-lg leading-tight font-semibold tabular-nums whitespace-nowrap"
				>
					<span class="sr-only">Subtotal: </span>{{ subtotal() }}
				</p>
			</header>
			<ng-content />
		</section>
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class SummaryGroup {
	readonly heading = input.required<string>();
	readonly hint = input.required<string>();
	readonly subtotal = input.required<string>();

	protected readonly headingId = `summary-group-${nextGroupId++}`;
}
