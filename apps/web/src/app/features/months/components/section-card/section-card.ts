import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output
} from "@angular/core";

import { type Transaction } from "../../../../core/models";
import { UiActionMenu, type UiActionMenuItem } from "../../../../shared/ui";
import { formatMoney } from "../../../../shared/utils/money";
import { MoneyPipe } from "../../../../shared/utils/money.pipe";
import { restLabel } from "../../contact-label";
import { type PaidToggle } from "../../inject-paid-toggle";
import { type SectionCard as SectionCardData } from "../../month-view.model";
import { ProgressRing } from "../progress-ring/progress-ring";
import { TransactionLine } from "../transaction-line/transaction-line";
import { type SectionCardAction } from "./section-card.model";

const FULL_SHARE_PERCENT = 100;
const COUNTED_CARD_CLASS = "border-line bg-surface shadow-card";
const MUTED_CARD_CLASS =
	"border-dashed border-line-hover bg-[color-mix(in_srgb,var(--color-surface)_55%,var(--color-canvas))] [--ring-hole:color-mix(in_srgb,var(--color-surface)_55%,var(--color-canvas))]";

const CARD_ACTIONS: readonly UiActionMenuItem[] = [
	{ id: "edit", label: "Editar sección", icon: "edit" },
	{
		id: "delete",
		label: "Eliminar sección",
		icon: "delete",
		tone: "danger",
		separated: true
	}
];

@Component({
	selector: "app-section-card",
	imports: [MoneyPipe, ProgressRing, TransactionLine, UiActionMenu],
	template: `
		<article
			class="overflow-hidden rounded-card border"
			[class]="cardClass()"
			[attr.aria-labelledby]="headingId()"
		>
			<header class="flex items-center gap-3 py-3.5 pr-2 pl-4">
				<app-progress-ring
					[paid]="card().summary.paidCount"
					[total]="card().summary.rowCount"
				/>
				<div class="min-w-0 flex-1">
					<h3
						class="m-0 truncate text-lead leading-tight font-semibold"
						[id]="headingId()"
					>
						{{ card().section.name }}
					</h3>
					@if (shareChip() || restChip() || !countsInTotal()) {
						<p class="m-0 mt-1 flex flex-wrap gap-1.5">
							@if (shareChip(); as share) {
								<span
									class="inline-flex items-center rounded-full bg-brand-subtle px-1.5 text-caption leading-normal font-medium text-brand"
									>{{ share }}</span
								>
							}
							@if (restChip(); as rest) {
								<span
									class="inline-flex max-w-full items-center gap-[3px] rounded-full border border-line px-1.5 text-caption leading-normal font-medium text-fg-secondary"
								>
									<span
										aria-hidden="true"
										class="material-icons !text-xs"
										>call_split</span
									><span class="truncate">{{ rest }}</span>
								</span>
							}
							@if (!countsInTotal()) {
								<span
									class="inline-flex items-center gap-[3px] rounded-full border border-line px-1.5 text-caption leading-normal font-medium text-fg-secondary"
								>
									<span
										aria-hidden="true"
										class="material-icons !text-xs"
										>visibility_off</span
									>No suma al total
								</span>
							}
						</p>
					}
				</div>
				<div class="text-right">
					<span
						class="block font-display text-lg leading-tight font-semibold tabular-nums whitespace-nowrap"
						>{{
							(isShared()
								? card().summary.myShare
								: card().summary.total
							) | money
						}}</span
					>
					@if (isShared()) {
						<span class="text-xs text-fg-muted tabular-nums"
							>de {{ card().summary.total | money }}</span
						>
					}
				</div>
				<ui-action-menu
					[label]="'Acciones de ' + card().section.name"
					[heading]="card().section.name"
					[items]="actions"
					(selected)="onAction($event)"
				/>
			</header>
			@if (card().rows.length > 0) {
				<ul class="m-0 list-none p-0">
					@for (row of card().rows; track row.id) {
						<li>
							<app-transaction-line
								[row]="row"
								[contactNames]="card().contactNames"
								[paid]="paid().isPaid(row)"
								[saving]="paid().isSaving(row)"
								(paidChange)="paid().toggle(row, $event)"
								(opened)="rowOpened.emit(row)"
							/>
						</li>
					}
				</ul>
			}
			<button
				type="button"
				class="flex min-h-[44px] w-full items-center gap-2 border-t border-line px-4 text-compact text-fg-muted transition hover:bg-brand-subtle hover:text-brand focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
				(click)="rowAdded.emit()"
			>
				<span aria-hidden="true" class="material-icons text-lg"
					>add</span
				>
				Agregar en {{ card().section.name }}
			</button>
		</article>
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class SectionCard {
	readonly card = input.required<SectionCardData>();
	readonly paid = input.required<PaidToggle>();
	readonly rowOpened = output<Transaction>();
	readonly rowAdded = output<void>();
	readonly action = output<SectionCardAction>();

	protected readonly actions = CARD_ACTIONS;

	protected readonly headingId = computed(
		() => `section-${this.card().section.id}`
	);
	protected readonly countsInTotal = computed(
		() => this.card().section.countsInTotal
	);
	protected readonly cardClass = computed(() =>
		this.countsInTotal() ? COUNTED_CARD_CLASS : MUTED_CARD_CLASS
	);
	protected readonly isShared = computed(
		() => this.card().summary.myShare !== this.card().summary.total
	);
	protected readonly shareChip = computed(() => {
		const { shareType, shareValue } = this.card().section;
		if (shareType === "fixed") {
			return `Mi parte ${formatMoney(shareValue)}`;
		}
		return shareValue === FULL_SHARE_PERCENT
			? null
			: `Mi parte ${shareValue}%`;
	});

	protected readonly restChip = computed(() => {
		const { section, contactNames } = this.card();
		return section.defaultContactId
			? restLabel(contactNames, section.defaultContactId)
			: null;
	});

	protected onAction(id: string) {
		if (id === "edit" || id === "delete") {
			this.action.emit(id);
		}
	}
}
