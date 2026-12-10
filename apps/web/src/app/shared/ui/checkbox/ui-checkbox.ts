import {
	ChangeDetectionStrategy,
	Component,
	input,
	model
} from "@angular/core";
import { NgpCheckbox } from "ng-primitives/checkbox";

@Component({
	selector: "ui-checkbox",
	imports: [NgpCheckbox],
	template: `
		<span
			class="ui-checkbox__box"
			ngpCheckbox
			[(ngpCheckboxChecked)]="checked"
			[ngpCheckboxIndeterminate]="indeterminate()"
			[ngpCheckboxDisabled]="disabled() || busy()"
			[attr.aria-label]="ariaLabel() || label() || null"
			[attr.aria-busy]="busy() || null"
		>
			<svg
				class="ui-checkbox__indicator"
				viewBox="0 0 16 16"
				fill="none"
				aria-hidden="true"
			>
				<path
					d="M3.5 8.5L6.5 11.5L12.5 4.5"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
			<svg
				class="ui-checkbox__indicator ui-checkbox__indicator--mixed"
				viewBox="0 0 16 16"
				fill="none"
				aria-hidden="true"
			>
				<path
					d="M4 8H12"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
				/>
			</svg>
		</span>
		@if (label()) {
			<span class="ui-checkbox__label" aria-hidden="true">{{
				label()
			}}</span>
		}
		<ng-content />
	`,
	host: {
		class: "ui-checkbox",
		"[attr.data-disabled]": "disabled() ? '' : null",
		"(click)": "toggleFromHost($event)"
	},
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class UiCheckbox {
	readonly checked = model(false);
	readonly indeterminate = input(false);
	readonly disabled = input(false);
	readonly busy = input(false);
	readonly label = input<string>("");
	readonly ariaLabel = input<string>("");

	protected toggleFromHost(event: MouseEvent) {
		const handledByBox = event.defaultPrevented;
		if (handledByBox || this.disabled() || this.busy()) {
			return;
		}
		this.checked.set(!this.checked());
	}
}
