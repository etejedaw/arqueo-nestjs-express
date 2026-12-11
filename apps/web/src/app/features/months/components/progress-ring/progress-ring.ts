import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input
} from "@angular/core";

const FULL_PERCENT = 100;

@Component({
	selector: "app-progress-ring",
	template: `
		<span
			role="img"
			class="relative grid size-[30px] place-items-center rounded-full"
			[style.background]="fill()"
			[attr.aria-label]="label()"
		>
			<span
				aria-hidden="true"
				class="absolute inset-[3px] rounded-full bg-[var(--ring-hole,var(--color-surface))]"
			></span>
			<span
				aria-hidden="true"
				class="relative text-tiny font-semibold tabular-nums text-fg-secondary"
				>{{ paid() }}/{{ total() }}</span
			>
		</span>
	`,
	host: { class: "block shrink-0" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProgressRing {
	readonly paid = input.required<number>();
	readonly total = input.required<number>();

	protected readonly label = computed(() => {
		const total = this.total();
		if (total === 0) {
			return "Sin filas";
		}
		const noun = total === 1 ? "fila pagada" : "filas pagadas";
		return `${this.paid()} de ${total} ${noun}`;
	});

	protected readonly fill = computed(() => {
		const total = this.total();
		const percent = total > 0 ? (this.paid() * FULL_PERCENT) / total : 0;
		return `conic-gradient(var(--color-brand) ${percent}%, var(--color-line) 0)`;
	});
}
