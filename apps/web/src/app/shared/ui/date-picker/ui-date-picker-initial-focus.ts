import { afterNextRender, Directive, ElementRef, inject } from "@angular/core";

export function findFocusedDay(container: HTMLElement) {
	return container.querySelector<HTMLButtonElement>(
		'[data-day][tabindex="0"]'
	);
}

@Directive({ selector: "[uiDatePickerInitialFocus]" })
export class UiDatePickerInitialFocus {
	constructor() {
		const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
		afterNextRender({
			read: () => findFocusedDay(host)?.focus()
		});
	}
}
