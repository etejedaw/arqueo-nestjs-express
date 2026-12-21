import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output
} from "@angular/core";
import { RouterLink } from "@angular/router";

import { type MonthRef } from "../../../../core/models";
import { UiButton, UiEmptyState } from "../../../../shared/ui";
import {
	monthContactsPath,
	monthLabel,
	monthPath
} from "../../../../shared/utils/month-calendar";
import { type LoadProblem } from "../../load-problem";

@Component({
	selector: "app-load-failure",
	imports: [RouterLink, UiButton, UiEmptyState],
	template: `
		@switch (problem()) {
			@case ("missing-month") {
				<ui-empty-state
					class="rounded-card border border-line bg-surface"
					icon="event_note"
					[heading]="label() + ' todavía no existe'"
					hint="Crea el mes primero: los resúmenes por contacto salen de sus filas."
				>
					<a uiButton [routerLink]="monthPath()"
						>Ir a {{ lowerLabel() }}</a
					>
				</ui-empty-state>
			}
			@case ("missing-contact") {
				<ui-empty-state
					class="rounded-card border border-line bg-surface"
					icon="person_off"
					heading="Este contacto no existe"
					hint="Puede que el enlace esté incompleto o que el contacto no sea tuyo."
				>
					<a uiButton [routerLink]="contactsPath()"
						>Ver los contactos de {{ lowerLabel() }}</a
					>
				</ui-empty-state>
			}
			@default {
				<ui-empty-state
					class="rounded-card border border-line bg-surface"
					icon="cloud_off"
					[heading]="failedHeading()"
					hint="Puede ser la conexión o el servidor. Tus datos no se tocaron."
				>
					<button uiButton type="button" (click)="retried.emit()">
						<span aria-hidden="true" class="material-icons text-lg"
							>refresh</span
						>
						Reintentar
					</button>
				</ui-empty-state>
			}
		}
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoadFailure {
	readonly problem = input.required<LoadProblem>();
	readonly month = input.required<MonthRef>();
	readonly failedHeading = input.required<string>();
	readonly retried = output<void>();

	protected readonly label = computed(() => monthLabel(this.month()));
	protected readonly lowerLabel = computed(() => this.label().toLowerCase());
	protected readonly monthPath = computed(() => monthPath(this.month()));
	protected readonly contactsPath = computed(() =>
		monthContactsPath(this.month())
	);
}
