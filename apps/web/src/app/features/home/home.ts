import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject
} from "@angular/core";

import { AuthService } from "../../core/services/auth";
import { UiEmptyState, UiEyebrow } from "../../shared/ui";

@Component({
	selector: "app-home",
	imports: [UiEmptyState, UiEyebrow],
	template: `
		<header>
			<span uiEyebrow tone="brand">Inicio</span>
			<h1
				class="m-0 mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl"
			>
				{{ greeting() }}
			</h1>
		</header>
		<ui-empty-state
			class="mt-8 rounded-card border border-line bg-surface"
			icon="calendar_month"
			heading="Aquí vas a ver tus meses"
			hint="Cuando haya meses registrados, cada uno va a aparecer aquí con sus ingresos, sus gastos y lo que queda."
		/>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class Home {
	private readonly user = inject(AuthService).user;

	protected readonly greeting = computed(() => {
		const name = this.user()?.name.trim();
		return name ? `Hola, ${name}` : "Hola";
	});
}
