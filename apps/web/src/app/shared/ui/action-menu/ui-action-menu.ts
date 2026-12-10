import { NgTemplateOutlet } from "@angular/common";
import {
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	inject,
	input,
	output,
	signal,
	viewChild
} from "@angular/core";
import { NgpMenu, NgpMenuItem, NgpMenuTrigger } from "ng-primitives/menu";

import { ViewportService } from "../../../core/services/viewport";
import { UiBottomSheet } from "../bottom-sheet/ui-bottom-sheet";
import { UiIconButton } from "../icon-button/ui-icon-button";
import { UiEyebrow } from "../label/ui-eyebrow";
import { type UiActionMenuItem } from "./ui-action-menu.model";

const MENU_ITEM_CLASS =
	"w-full flex items-center gap-2.5 min-h-9 px-2.5 rounded bg-transparent border-0 text-left text-sm text-fg-secondary outline-none cursor-pointer hover:bg-surface-hover hover:text-fg focus-visible:bg-surface-hover focus-visible:text-fg data-[disabled]:opacity-40 data-[disabled]:cursor-default";

const SHEET_ITEM_CLASS =
	"w-full min-h-14 flex items-center gap-3 px-4 rounded-card bg-transparent border-0 text-base font-medium text-fg text-left cursor-pointer transition active:bg-surface disabled:opacity-40 disabled:cursor-default";

@Component({
	selector: "ui-action-menu",
	imports: [
		NgTemplateOutlet,
		NgpMenu,
		NgpMenuItem,
		NgpMenuTrigger,
		UiBottomSheet,
		UiEyebrow,
		UiIconButton
	],
	templateUrl: "./ui-action-menu.html",
	host: { class: "contents" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class UiActionMenu {
	readonly label = input.required<string>();
	readonly heading = input.required<string>();
	readonly items = input.required<readonly UiActionMenuItem[]>();
	readonly icon = input("more_horiz");
	readonly selected = output<string>();

	private readonly trigger = viewChild.required("trigger", {
		read: ElementRef<HTMLButtonElement>
	});

	protected readonly isMobile = inject(ViewportService).isMobile;
	protected readonly sheetOpen = signal(false);
	protected readonly menuItemClass = MENU_ITEM_CLASS;
	protected readonly sheetItemClass = SHEET_ITEM_CLASS;

	focusTrigger() {
		this.trigger().nativeElement.focus({ preventScroll: true });
	}

	protected openSheet() {
		if (this.isMobile()) {
			this.sheetOpen.set(true);
		}
	}

	protected closeSheet() {
		this.sheetOpen.set(false);
	}

	protected select(item: UiActionMenuItem) {
		if (item.disabled) {
			return;
		}
		this.closeSheet();
		this.selected.emit(item.id);
	}
}
