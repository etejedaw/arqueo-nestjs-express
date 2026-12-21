import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output
} from "@angular/core";

import { type Transaction } from "../../../../core/models";
import { UiCheckbox } from "../../../../shared/ui";
import { formatMoney } from "../../../../shared/utils/money";
import { MoneyPipe } from "../../../../shared/utils/money.pipe";
import { restLabel } from "../../contact-label";
import { type ContactNames } from "../../month-view.model";
import { type LineChip } from "./transaction-line.model";

const CHIP_CLASS =
	"inline-flex max-w-full items-center gap-[3px] rounded-full border px-1.5 text-caption font-medium leading-normal whitespace-nowrap";
const NEUTRAL_CHIP_CLASS = `${CHIP_CLASS} border-line text-fg-secondary`;
const BRAND_CHIP_CLASS = `${CHIP_CLASS} border-transparent bg-brand-subtle text-brand`;

function spoken({ label, spokenLabel }: LineChip): string {
	return spokenLabel ?? label.charAt(0).toLowerCase() + label.slice(1);
}

@Component({
	selector: "app-transaction-line",
	imports: [MoneyPipe, UiCheckbox],
	template: `
		<div
			class="grid min-h-[44px] grid-cols-[44px_minmax(0,1fr)] items-center border-t border-line"
		>
			<ui-checkbox
				class="justify-center self-stretch"
				[ariaLabel]="'Pagado: ' + row().description"
				[checked]="paid()"
				[busy]="saving()"
				(checkedChange)="paidChange.emit($event)"
			/>
			<button
				type="button"
				class="grid min-h-[44px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-1.5 pr-4 text-left transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
				[attr.aria-label]="openLabel()"
				(click)="opened.emit()"
			>
				<span class="min-w-0">
					<span
						class="block truncate"
						[class.text-fg]="!paid()"
						[class.text-fg-muted]="paid()"
						[class.line-through]="paid()"
						[class.decoration-line-hover]="paid()"
						>{{ row().description }}</span
					>
					@if (chips().length > 0) {
						<span class="mt-0.5 flex flex-wrap gap-1">
							@for (chip of chips(); track chip.icon) {
								<span
									[class]="
										chip.tone === 'brand'
											? brandChipClass
											: neutralChipClass
									"
								>
									<span
										aria-hidden="true"
										class="material-icons !text-xs"
										>{{ chip.icon }}</span
									><span class="truncate">{{
										chip.label
									}}</span>
								</span>
							}
						</span>
					}
				</span>
				<span class="text-right leading-tight">
					<span
						class="block font-medium tabular-nums whitespace-nowrap"
						>{{ row().amount | money }}</span
					>
					@if (isShared()) {
						<span class="text-xs tabular-nums text-brand"
							>mía {{ row().myShare | money }}</span
						>
					}
				</span>
			</button>
		</div>
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class TransactionLine {
	readonly row = input.required<Transaction>();
	readonly paid = input.required<boolean>();
	readonly saving = input(false);
	readonly contactNames = input<ContactNames>(new Map());
	readonly paidChange = output<boolean>();
	readonly opened = output<void>();

	protected readonly brandChipClass = BRAND_CHIP_CLASS;
	protected readonly neutralChipClass = NEUTRAL_CHIP_CLASS;

	protected readonly isShared = computed(
		() => this.row().myShare !== this.row().amount
	);

	private readonly contactChips = computed(() => {
		const { contactId, splitContactId, debtor } = this.row();
		const names = this.contactNames();
		const chips: LineChip[] = [];
		if (contactId) {
			const name = names.get(contactId);
			chips.push({
				icon: "person",
				label: name ?? "Con contacto",
				spokenLabel: name ? `contacto ${name}` : undefined,
				tone: "neutral"
			});
		}
		if (splitContactId) {
			chips.push({
				icon: "call_split",
				label: restLabel(names, splitContactId),
				tone: "neutral"
			});
		}
		if (debtor) {
			const amount = formatMoney(debtor.amount);
			const name = names.get(debtor.contactId);
			chips.push({
				icon: "currency_exchange",
				label: name
					? `${name} devuelve ${amount}`
					: `Te devuelven ${amount}`,
				spokenLabel: name ? `${name} devuelve ${amount}` : undefined,
				tone: "neutral"
			});
		}
		return chips;
	});

	protected readonly openLabel = computed(() => {
		const row = this.row();
		const parts = [`Editar ${row.description}`, formatMoney(row.amount)];
		if (this.isShared()) {
			parts.push(`mía ${formatMoney(row.myShare)}`);
		}
		parts.push(...this.chips().map(spoken));
		return parts.join(", ");
	});

	protected readonly chips = computed(() => {
		const row = this.row();
		const chips: LineChip[] = [];
		if (row.installment) {
			chips.push({
				icon: "credit_card",
				label: `Cuota ${row.installment.number} de ${row.installment.total}`,
				tone: "brand"
			});
		} else if (row.series?.kind === "recurring" && !row.series.endedAt) {
			chips.push({ icon: "repeat", label: "Cada mes", tone: "neutral" });
		}
		chips.push(...this.contactChips());
		if (row.items.length > 0) {
			chips.push({
				icon: "format_list_bulleted",
				label:
					row.items.length === 1
						? "1 ítem"
						: `${row.items.length} ítems`,
				tone: "neutral"
			});
		}
		if (row.notes) {
			chips.push({
				icon: "sticky_note_2",
				label: "Nota",
				tone: "neutral"
			});
		}
		return chips;
	});
}
