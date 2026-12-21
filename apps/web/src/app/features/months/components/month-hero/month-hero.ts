import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output
} from "@angular/core";

import { type MonthRef, type MonthSummary } from "../../../../core/models";
import { UiButton, UiEyebrow } from "../../../../shared/ui";
import {
	MoneyPipe,
	SignedMoneyPipe
} from "../../../../shared/utils/money.pipe";
import { monthLabel } from "../../../../shared/utils/month-calendar";
import { FlowBar } from "../flow-bar/flow-bar";

@Component({
	selector: "app-month-hero",
	imports: [FlowBar, MoneyPipe, SignedMoneyPipe, UiButton, UiEyebrow],
	template: `
		<section
			aria-labelledby="month-balance"
			class="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-6 pt-7 pb-5 max-sm:grid-cols-1 max-sm:gap-4 max-sm:pt-4"
		>
			<div class="min-w-0">
				<h1 id="month-balance" class="m-0">
					<span uiEyebrow tone="brand">{{ label() }} · balance</span>
					<span
						class="mt-1 block font-display text-[clamp(2.6rem,6vw,4.25rem)] leading-none font-bold tracking-[-0.04em] tabular-nums"
						[class.text-fg]="summary().balance >= 0"
						[class.text-expense]="summary().balance < 0"
						><span class="sr-only">: </span
						>{{ summary().balance | money }}</span
					>
				</h1>
				<p class="m-0 mt-2.5 text-[0.9375rem] text-fg-secondary">
					Entran{{ " "
					}}<strong class="font-semibold text-income">{{
						summary().income | signedMoney: "income"
					}}</strong
					>{{ " " }}y salen{{ " "
					}}<strong class="font-semibold text-expense">{{
						summary().expenses | signedMoney: "expense"
					}}</strong
					>, contando solo mi parte.
				</p>
			</div>
			<div class="flex flex-wrap gap-2">
				<button
					uiButton
					variant="secondary"
					type="button"
					(click)="sectionAdded.emit()"
				>
					<span aria-hidden="true" class="material-icons text-lg"
						>create_new_folder</span
					>
					Nueva sección
				</button>
				@if (canAddRows()) {
					<button
						uiButton
						type="button"
						class="max-sm:!hidden"
						(click)="rowAdded.emit()"
					>
						<span aria-hidden="true" class="material-icons text-lg"
							>add</span
						>
						Agregar fila
					</button>
				}
			</div>
		</section>

		<section aria-label="Adónde va lo que entra" class="mb-7">
			<app-flow-bar [summary]="summary()" />
			<p
				class="m-0 mt-3.5 inline-flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-2 text-compact"
				[class]="pendingClass()"
			>
				@if (summary().pendingExpenses !== 0) {
					<span aria-hidden="true" class="material-icons !text-base"
						>schedule</span
					>Por pagar {{ summary().pendingExpenses | money }}
				} @else {
					<span aria-hidden="true" class="material-icons !text-base"
						>task_alt</span
					>Nada por pagar
				}
			</p>
		</section>
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class MonthHero {
	readonly month = input.required<MonthRef>();
	readonly summary = input.required<MonthSummary>();
	readonly canAddRows = input(true);
	readonly rowAdded = output<void>();
	readonly sectionAdded = output<void>();

	protected readonly label = computed(() => monthLabel(this.month()));
	protected readonly pendingClass = computed(() =>
		this.summary().pendingExpenses === 0
			? "bg-success/12 text-success"
			: "bg-warning/12 text-warning"
	);
}
