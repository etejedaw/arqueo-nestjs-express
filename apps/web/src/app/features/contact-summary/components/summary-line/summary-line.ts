import { ChangeDetectionStrategy, Component, input } from "@angular/core";

import { type ContactSummaryLine } from "../../../../core/models";
import { ItemDatePipe } from "../../../../shared/utils/item-date.pipe";
import { MoneyPipe } from "../../../../shared/utils/money.pipe";

@Component({
	selector: "app-summary-line",
	imports: [ItemDatePipe, MoneyPipe],
	template: `
		<div
			class="grid min-h-[44px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-1.5"
		>
			<div class="min-w-0">
				<p class="m-0 break-words">
					{{ line().description }}
					@if (line().installment; as installment) {
						<span
							aria-hidden="true"
							class="text-fg-secondary tabular-nums"
							>({{ installment.number }}/{{
								installment.total
							}})</span
						>
						<span class="sr-only"
							>cuota {{ installment.number }} de
							{{ installment.total }}</span
						>
					}
				</p>
				<p class="m-0 text-xs break-words text-fg-muted">
					{{ line().sectionName }}
				</p>
			</div>
			<span class="font-medium tabular-nums whitespace-nowrap">{{
				line().amount | money
			}}</span>
		</div>
		@if (line().items.length > 0) {
			<ul
				class="m-0 mb-2.5 ml-4 grid list-none gap-1 border-l-2 border-line py-0 pr-4 pl-3 text-compact text-fg-secondary"
				[attr.aria-label]="'Detalle de ' + line().description"
			>
				@for (item of line().items; track item.id) {
					<li
						class="grid grid-cols-[52px_minmax(0,1fr)_auto] items-baseline gap-2"
					>
						<time
							class="text-xs text-fg-muted"
							[attr.datetime]="item.date"
							>{{ item.date | itemDate }}</time
						>
						<span class="break-words">{{ item.description }}</span>
						<span class="tabular-nums whitespace-nowrap">{{
							item.amount | money
						}}</span>
					</li>
				}
			</ul>
		}
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class SummaryLine {
	readonly line = input.required<ContactSummaryLine>();
}
