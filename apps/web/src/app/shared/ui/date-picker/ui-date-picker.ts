import { NgTemplateOutlet } from "@angular/common";
import {
	booleanAttribute,
	ChangeDetectionStrategy,
	Component,
	computed,
	type ElementRef,
	input,
	model,
	output,
	signal,
	viewChild
} from "@angular/core";
import { NgpDatePicker } from "ng-primitives/date-picker";
import { NgpPopover, NgpPopoverTrigger } from "ng-primitives/popover";

import { UiBottomSheet } from "../bottom-sheet/ui-bottom-sheet";
import { UiButton } from "../button/ui-button";
import { UiIconButton } from "../icon-button/ui-icon-button";
import { injectCalendarOpening } from "./calendar-opening";
import {
	CALENDAR_FIRST_DAY_OF_WEEK,
	clampDate,
	formatDateDisplay,
	formatDateValue,
	parseDateValue,
	startOfDay
} from "./date-picker-value";
import { UiCalendarPanel } from "./ui-calendar-panel";
import { UiDatePickerInitialFocus } from "./ui-date-picker-initial-focus";

@Component({
	selector: "ui-date-picker",
	imports: [
		NgTemplateOutlet,
		NgpDatePicker,
		NgpPopover,
		NgpPopoverTrigger,
		UiBottomSheet,
		UiButton,
		UiCalendarPanel,
		UiIconButton,
		UiDatePickerInitialFocus
	],
	templateUrl: "./ui-date-picker.html",
	host: { class: "block min-w-0" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class UiDatePicker {
	readonly value = model<string>("");
	readonly label = input.required<string>();
	readonly triggerId = input<string | null>(null);
	readonly heading = input<string | null>(null);
	readonly placeholder = input("Elegir fecha");
	readonly minDate = input<string | null | undefined>(null);
	readonly maxDate = input<string | null | undefined>(null);
	readonly clearable = input(false, { transform: booleanAttribute });
	readonly disabled = input(false);
	readonly invalid = input(false);
	readonly touched = input<boolean | null>(null);
	readonly describedBy = input<string | null>(null);
	readonly touch = output<void>();

	protected readonly firstDayOfWeek = CALENDAR_FIRST_DAY_OF_WEEK;
	protected readonly opening = injectCalendarOpening({
		isDisabled: () => this.disabled(),
		prepare: () => this.prepareFocusedDay(),
		closed: () => this.touch.emit()
	});
	protected readonly focusedDay = signal(startOfDay(new Date()));
	private readonly popoverTrigger = viewChild(NgpPopoverTrigger);
	private readonly calendarPanel = viewChild(UiCalendarPanel);
	private readonly trigger =
		viewChild.required<ElementRef<HTMLButtonElement>>("trigger");

	protected readonly selected = computed(() => parseDateValue(this.value()));
	protected readonly minDay = computed(() => {
		const min = parseDateValue(this.minDate());
		return min ? startOfDay(min) : undefined;
	});
	protected readonly maxDay = computed(() => {
		const max = parseDateValue(this.maxDate());
		return max ? startOfDay(max) : undefined;
	});
	protected readonly displayText = computed(() => {
		const selected = this.selected();
		return selected ? formatDateDisplay(selected) : null;
	});
	protected readonly sheetHeading = computed(
		() => this.heading() ?? this.label()
	);
	protected readonly showInvalid = computed(
		() => this.invalid() && this.touched() !== false
	);
	protected readonly canClear = computed(
		() => this.clearable() && !!this.value() && !this.disabled()
	);
	protected readonly todayDisabled = computed(() => {
		const today = startOfDay(new Date());
		const minDay = this.minDay();
		const maxDay = this.maxDay();
		return (!!minDay && today < minDay) || (!!maxDay && today > maxDay);
	});
	protected readonly triggerLabel = computed(
		() => `${this.label()}: ${this.displayText() ?? this.placeholder()}`
	);

	focus(options?: FocusOptions) {
		this.trigger().nativeElement.focus(options);
	}

	protected close() {
		this.opening.closeSheet();
		void this.popoverTrigger()?.hide("keyboard");
	}

	protected onFocusedDayChange(date: Date) {
		this.focusedDay.set(startOfDay(date));
	}

	protected onDayPicked(date: Date | undefined) {
		if (!date) {
			return;
		}
		this.commit(startOfDay(date));
		this.close();
	}

	protected pickToday() {
		const today = startOfDay(new Date());
		this.focusedDay.set(today);
		this.calendarPanel()?.showDays();
		this.onDayPicked(today);
	}

	protected clear() {
		if (!this.value()) {
			return;
		}
		this.value.set("");
		this.touch.emit();
	}

	protected clearFromPanel() {
		this.clear();
		this.close();
	}

	private commit(date: Date) {
		const bounded = clampDate(
			date,
			this.minDay() ?? null,
			this.maxDay() ?? null
		);
		const next = formatDateValue(bounded);
		if (next !== this.value()) {
			this.value.set(next);
		}
	}

	private prepareFocusedDay() {
		const selected = this.selected();
		const fallback = clampDate(
			startOfDay(new Date()),
			this.minDay() ?? null,
			this.maxDay() ?? null
		);
		this.focusedDay.set(selected ? startOfDay(selected) : fallback);
	}
}
