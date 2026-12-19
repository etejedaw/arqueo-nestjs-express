import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	model
} from "@angular/core";

import { type Contact } from "../../../../core/models";
import {
	UiButton,
	UiChipGroup,
	type UiChipOption,
	UiSkeleton
} from "../../../../shared/ui";
import { type ContactChoices } from "../../inject-contact-choices";

function optionOf({ id, name, deletedAt }: Contact): UiChipOption {
	return { value: id, label: deletedAt ? `${name} (desactivado)` : name };
}

@Component({
	selector: "app-contact-picker",
	imports: [UiButton, UiChipGroup, UiSkeleton],
	template: `
		@if (choices().all()) {
			@if (hasContactOptions()) {
				<ui-chip-group
					mode="single"
					[label]="label()"
					[allowEmpty]="false"
					[options]="options()"
					[value]="[value()]"
					(valueChange)="choose($event)"
				/>
			} @else {
				<p class="m-0 text-xs text-fg-muted">
					{{
						emptyLabel()
							? emptyLabel() + ". No hay otro contacto activo:"
							: "No tienes contactos activos:"
					}}
					créalos en Contactos, en la barra de arriba.
				</p>
			}
		} @else if (choices().hasFailed()) {
			<p
				class="m-0 flex flex-wrap items-center gap-2 text-xs text-fg-secondary"
			>
				No pudimos cargar tus contactos. Lo que ya estaba asignado no
				cambia.
				<button
					uiButton
					variant="ghost"
					size="sm"
					type="button"
					(click)="choices().reload()"
				>
					Reintentar
				</button>
			</p>
		} @else {
			<ui-skeleton aria-hidden="true" class="h-8 w-48" />
			<span class="sr-only" role="status">Cargando los contactos</span>
		}
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ContactPicker {
	readonly label = input.required<string>();
	readonly choices = input.required<ContactChoices>();
	readonly emptyLabel = input("");
	readonly assignedId = input<string | null>(null);
	readonly inheritedId = input<string | null>(null);
	readonly value = model.required<string>();

	private readonly contactOptions = computed(() => {
		const chosen = this.value();
		return (this.choices().all() ?? [])
			.filter(({ id, deletedAt }) => {
				if (id === chosen || id === this.assignedId()) {
					return true;
				}
				return deletedAt === null && id !== this.inheritedId();
			})
			.map(optionOf);
	});

	protected readonly hasContactOptions = computed(
		() => this.contactOptions().length > 0
	);
	protected readonly options = computed((): readonly UiChipOption[] =>
		this.emptyLabel()
			? [
					{ value: "", label: this.emptyLabel() },
					...this.contactOptions()
				]
			: this.contactOptions()
	);

	protected choose([id]: readonly string[]) {
		this.value.set(id);
	}
}
