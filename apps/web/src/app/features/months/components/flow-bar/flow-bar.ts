import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input
} from "@angular/core";

import { type MonthSummary } from "../../../../core/models";
import { formatPercentOfIncome } from "../../../../shared/utils/money";
import { type FlowSegment } from "./flow-bar.model";

const OPACITY_STEP = 0.13;
const MIN_OPACITY = 0.35;

@Component({
	selector: "app-flow-bar",
	template: `
		@if (hasIncome()) {
			<div
				role="img"
				class="flex h-3.5 overflow-hidden rounded-full bg-surface outline outline-1 outline-line"
				[attr.aria-label]="description()"
			>
				@for (segment of segments(); track segment.id) {
					<span
						class="h-full border-r-2 border-canvas bg-expense motion-safe:transition-[flex-grow] motion-safe:duration-300"
						[style.flex-grow]="segment.percent"
						[style.opacity]="segment.opacity"
					></span>
				}
				@if (freePercent() > 0) {
					<span
						class="h-full bg-[repeating-linear-gradient(135deg,var(--color-brand-subtle)_0_6px,transparent_6px_12px)]"
						[style.flex-grow]="freePercent()"
					></span>
				}
			</div>
			<ul
				aria-hidden="true"
				class="m-0 mt-2.5 flex list-none flex-wrap gap-x-[18px] gap-y-1.5 p-0 text-xs text-fg-secondary"
			>
				@for (segment of segments(); track segment.id) {
					<li class="flex items-center gap-1.5">
						<i
							class="size-2 rounded-[2px] bg-expense"
							[style.opacity]="segment.opacity"
						></i
						>{{ segment.name }}
						<b class="font-semibold text-fg tabular-nums">{{
							segment.label
						}}</b>
					</li>
				}
				<li class="flex items-center gap-1.5">
					<i class="size-2 rounded-[2px] bg-brand"></i>Libre
					<b class="font-semibold text-fg tabular-nums">{{
						freeLabel()
					}}</b>
				</li>
			</ul>
		} @else {
			<p class="m-0 text-compact text-fg-muted">
				No hay ingresos que sumen al total este mes, así que no se puede
				mostrar qué parte de lo que entra se lleva cada sección.
			</p>
		}
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class FlowBar {
	readonly summary = input.required<MonthSummary>();

	protected readonly hasIncome = computed(
		() => this.summary().balancePercentOfIncome !== null
	);

	protected readonly segments = computed(() =>
		this.summary()
			.sections.filter(
				section =>
					section.type === "expense" &&
					section.countsInTotal &&
					section.percentOfIncome !== null &&
					section.percentOfIncome > 0
			)
			.map((section, index): FlowSegment => ({
				id: section.id,
				name: section.name,
				percent: section.percentOfIncome ?? 0,
				label: formatPercentOfIncome(section.percentOfIncome ?? 0),
				opacity: Math.max(MIN_OPACITY, 1 - index * OPACITY_STEP)
			}))
	);

	protected readonly freePercent = computed(
		() => this.summary().balancePercentOfIncome ?? 0
	);

	protected readonly freeLabel = computed(() =>
		formatPercentOfIncome(this.freePercent())
	);

	protected readonly description = computed(() => {
		const parts = this.segments().map(
			segment => `${segment.name} ${segment.label}`
		);
		parts.push(`libre ${this.freeLabel()}`);
		return `Adónde va lo que entra: ${parts.join(", ")}.`;
	});
}
