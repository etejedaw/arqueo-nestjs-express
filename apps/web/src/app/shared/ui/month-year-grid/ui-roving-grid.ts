import {
	contentChildren,
	Directive,
	effect,
	input,
	signal,
	untracked
} from "@angular/core";
import {
	ngpRovingFocusGroup,
	NgpRovingFocusItem,
	provideRovingFocusGroupState
} from "ng-primitives/roving-focus";

@Directive({
	selector: "[uiRovingGrid]",
	providers: [provideRovingFocusGroupState({ inherit: false })],
	host: {
		"(keydown.arrowup)": "moveByRow($event, -1)",
		"(keydown.arrowdown)": "moveByRow($event, 1)"
	}
})
export class UiRovingGrid {
	readonly columns = input.required<number>({ alias: "uiRovingGrid" });
	readonly tabStopIndex = input.required<number>();

	private readonly items = contentChildren(NgpRovingFocusItem);
	private readonly group = ngpRovingFocusGroup({
		orientation: signal("horizontal"),
		inherit: false
	});

	constructor() {
		effect(() => {
			const tabStop = this.items()[this.tabStopIndex()];
			if (!tabStop) {
				return;
			}
			untracked(() => this.group.setTabStop(tabStop.id()));
		});
	}

	protected moveByRow(event: Event, direction: 1 | -1) {
		event.preventDefault();
		const items = this.items();
		const step = direction * this.columns();
		const current = items.findIndex(
			item => item.id() === this.group.activeItem()
		);
		if (current < 0) {
			return;
		}
		for (let index = current + step; items[index]; index += step) {
			if (items[index].disabled()) {
				continue;
			}
			this.group.setActiveItem(items[index].id(), "keyboard");
			return;
		}
	}
}
