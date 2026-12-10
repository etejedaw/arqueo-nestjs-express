import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	ElementRef,
	inject,
	Injector,
	input,
	output,
	Renderer2,
	signal,
	viewChild
} from "@angular/core";
import {
	NgpDatePickerCell,
	NgpDatePickerCellRender,
	NgpDatePickerDateButton,
	NgpDatePickerGrid,
	NgpDatePickerLabel,
	NgpDatePickerNextMonth,
	NgpDatePickerPreviousMonth
} from "ng-primitives/date-picker";

import { UiIconButton } from "../icon-button/ui-icon-button";
import { UiMonthYearGrid } from "../month-year-grid/ui-month-year-grid";
import {
	CALENDAR_WEEKDAYS,
	clampDate,
	formatCalendarDayLabel,
	formatMonthLabel,
	moveToMonth
} from "./date-picker-value";
import { UiCalendarFixedWeeks } from "./ui-calendar-fixed-weeks";
import { findFocusedDay } from "./ui-date-picker-initial-focus";

let nextCalendarPanelId = 0;

@Component({
	selector: "ui-calendar-panel",
	imports: [
		NgpDatePickerCell,
		NgpDatePickerCellRender,
		NgpDatePickerDateButton,
		NgpDatePickerGrid,
		NgpDatePickerLabel,
		NgpDatePickerNextMonth,
		NgpDatePickerPreviousMonth,
		UiCalendarFixedWeeks,
		UiIconButton,
		UiMonthYearGrid
	],
	templateUrl: "./ui-calendar-panel.html",
	host: {
		class: "grid gap-3 grid-cols-[minmax(0,1fr)] grid-rows-[auto_calc(2rem+6*(var(--calendar-day-size)+0.25rem))] [--calendar-day-size:40px] tap:[--calendar-day-size:44px]"
	},
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class UiCalendarPanel {
	readonly focusedDay = input.required<Date>();
	readonly minDay = input<Date>();
	readonly maxDay = input<Date>();
	readonly monthChange = output<Date>();
	protected readonly weekdays = CALENDAR_WEEKDAYS;
	protected readonly gridLabelId = `ui-calendar-month-${nextCalendarPanelId++}`;
	protected readonly monthYearOpen = signal(false);

	private readonly injector = inject(Injector);
	private readonly host =
		inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
	private readonly title =
		viewChild.required<ElementRef<HTMLButtonElement>>("title");
	private readonly monthYearGrid = viewChild(UiMonthYearGrid);
	private monthJustChosen = false;

	protected readonly monthLabel = computed(() =>
		formatMonthLabel(this.focusedDay())
	);
	protected readonly previousYear = computed(() => {
		const min = this.minDay();
		const year = this.focusedDay().getFullYear();
		return min && year <= min.getFullYear()
			? null
			: this.dayInYear(year - 1);
	});
	protected readonly nextYear = computed(() => {
		const max = this.maxDay();
		const year = this.focusedDay().getFullYear();
		return max && year >= max.getFullYear()
			? null
			: this.dayInYear(year + 1);
	});

	constructor() {
		const stopListening = inject(Renderer2).listen(
			this.host,
			"click",
			(event: MouseEvent) => this.dropClickCarriedFromMonth(event),
			{ capture: true }
		);
		inject(DestroyRef).onDestroy(stopListening);
	}

	showDays() {
		this.monthYearOpen.set(false);
	}

	protected dayLabel(date: Date) {
		return formatCalendarDayLabel(date);
	}

	protected toggleMonthYear() {
		if (this.monthYearOpen()) {
			this.showDays();
			this.title().nativeElement.focus({ preventScroll: true });
			return;
		}
		this.monthYearOpen.set(true);
		this.afterRender(() => this.monthYearGrid()?.focusShownMonth());
	}

	protected showMonth(month: Date | null) {
		if (month) {
			this.monthChange.emit(month);
		}
	}

	protected chooseMonth(month: Date) {
		this.monthJustChosen = true;
		this.monthChange.emit(month);
		this.showDays();
		this.afterRender(() => this.focusDay());
	}

	private focusDay() {
		const day = findFocusedDay(this.host);
		const target = day && !day.disabled ? day : this.title().nativeElement;
		target.focus({ preventScroll: true });
	}

	private dayInYear(year: number) {
		const day = this.focusedDay();
		return clampDate(
			moveToMonth(day, year, day.getMonth()),
			this.minDay() ?? null,
			this.maxDay() ?? null
		);
	}

	private dropClickCarriedFromMonth(event: MouseEvent) {
		this.monthJustChosen &&= event.detail > 1;
		if (!this.monthJustChosen) {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
	}

	private afterRender(read: () => void) {
		afterNextRender({ read }, { injector: this.injector });
	}
}
