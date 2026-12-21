import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output
} from "@angular/core";

import { type MonthRef } from "../../../../core/models";
import { UiButton, UiEmptyState } from "../../../../shared/ui";
import { monthLabel } from "../../../../shared/utils/month-calendar";

@Component({
	selector: "app-missing-month",
	imports: [UiButton, UiEmptyState],
	template: `
		<ui-empty-state
			class="mt-6 rounded-card border border-line bg-surface"
			icon="event_note"
			[heading]="label() + ' todavía no existe'"
			hint="Al crearlo se copian las secciones del mes anterior y las filas que se repiten cada mes o van en cuotas, sin pagar y sin ítems."
		>
			<button
				uiButton
				type="button"
				[attr.aria-busy]="creating() || null"
				(click)="onCreate()"
			>
				<span aria-hidden="true" class="material-icons text-lg"
					>add</span
				>
				{{
					creating()
						? "Creando " + lowerLabel() + "…"
						: "Crear " + lowerLabel()
				}}
			</button>
		</ui-empty-state>
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class MissingMonth {
	readonly month = input.required<MonthRef>();
	readonly creating = input(false);
	readonly create = output<void>();

	protected readonly label = computed(() => monthLabel(this.month()));
	protected readonly lowerLabel = computed(() => this.label().toLowerCase());

	protected onCreate() {
		if (this.creating()) {
			return;
		}
		this.create.emit();
	}
}
