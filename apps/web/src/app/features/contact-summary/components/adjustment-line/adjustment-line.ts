import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output
} from "@angular/core";

import { type ContactSummaryAdjustment } from "../../../../core/models";
import { formatSignedMoney } from "../../../../shared/utils/money";

@Component({
	selector: "app-adjustment-line",
	template: `
		<button
			type="button"
			class="grid min-h-[44px] w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-4 py-1.5 text-left transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
			[attr.aria-label]="
				'Editar ajuste ' + adjustment().description + ', ' + amount()
			"
			(click)="opened.emit()"
		>
			<span class="break-words">{{ adjustment().description }}</span>
			<span class="font-medium tabular-nums whitespace-nowrap">{{
				amount()
			}}</span>
			<span
				aria-hidden="true"
				class="material-icons !text-base text-fg-muted"
				>edit</span
			>
		</button>
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdjustmentLine {
	readonly adjustment = input.required<ContactSummaryAdjustment>();
	readonly opened = output<void>();

	protected readonly amount = computed(() =>
		formatSignedMoney(this.adjustment().amount, "income")
	);
}
