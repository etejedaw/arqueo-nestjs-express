import {
	afterRenderEffect,
	ChangeDetectionStrategy,
	Component,
	computed,
	type ElementRef,
	input,
	output,
	viewChild,
	viewChildren
} from "@angular/core";
import { NgpRovingFocusItem } from "ng-primitives/roving-focus";

import {
	clampDate,
	formatMonthLabel,
	moveToMonth,
	startOfDay
} from "../date-picker/date-picker-value";
import { UiEyebrow } from "../label/ui-eyebrow";
import { UiRovingGrid } from "./ui-roving-grid";

const GRID_COLUMNS = 4;
const FIRST_DEFAULT_YEAR = 2000;
const YEARS_AFTER_TODAY = 5;
const FOCUS_RING_INSET_PX = 4;

const MONTH_SHORT_NAMES = [
	"Ene",
	"Feb",
	"Mar",
	"Abr",
	"May",
	"Jun",
	"Jul",
	"Ago",
	"Sep",
	"Oct",
	"Nov",
	"Dic"
] as const;

const OPTION_CLASS =
	"min-h-[40px] tap:min-h-[44px] rounded-card border text-sm font-medium tabular-nums cursor-pointer transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-35 disabled:line-through";
const SELECTED_OPTION_CLASS = `${OPTION_CLASS} border-brand bg-brand-subtle text-brand`;
const IDLE_OPTION_CLASS = `${OPTION_CLASS} border-line bg-input-bg text-fg-secondary enabled:hover:border-line-hover enabled:hover:text-fg`;

let nextMonthYearGridId = 0;

@Component({
	selector: "ui-month-year-grid",
	imports: [NgpRovingFocusItem, UiEyebrow, UiRovingGrid],
	templateUrl: "./ui-month-year-grid.html",
	host: { class: "flex min-h-0 flex-col gap-3 text-left" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class UiMonthYearGrid {
	readonly month = input.required<Date>();
	readonly min = input<Date | null | undefined>(null);
	readonly max = input<Date | null | undefined>(null);
	readonly yearChosen = output<Date>();
	readonly monthChosen = output<Date>();

	protected readonly columns = GRID_COLUMNS;
	private readonly gridId = nextMonthYearGridId++;
	protected readonly yearHeadingId = `ui-month-year-grid-year-${this.gridId}`;
	protected readonly monthHeadingId = `ui-month-year-grid-month-${this.gridId}`;

	private readonly yearList =
		viewChild.required<ElementRef<HTMLElement>>("yearList");
	private readonly yearButtons =
		viewChildren<ElementRef<HTMLButtonElement>>("yearButton");
	private readonly monthButtons =
		viewChildren<ElementRef<HTMLButtonElement>>("monthButton");
	private readonly currentYear = new Date().getFullYear();

	private readonly minDay = computed(() => {
		const min = this.min();
		return min ? startOfDay(min) : null;
	});
	private readonly maxDay = computed(() => {
		const max = this.max();
		return max ? startOfDay(max) : null;
	});
	private readonly closestAllowedDay = computed(() =>
		clampDate(startOfDay(this.month()), this.minDay(), this.maxDay())
	);

	protected readonly shownYear = computed(() => this.month().getFullYear());
	protected readonly shownMonthIndex = computed(() =>
		this.month().getMonth()
	);

	protected readonly years = computed(() => {
		const shown = this.shownYear();
		const min = this.minDay()?.getFullYear() ?? null;
		const max = this.maxDay()?.getFullYear() ?? null;
		const first = min ?? Math.min(FIRST_DEFAULT_YEAR, max ?? shown);
		const last =
			max ?? Math.max(this.currentYear + YEARS_AFTER_TODAY, min ?? shown);
		const from = Math.min(first, shown);
		const to = Math.max(last, shown);
		return Array.from({ length: to - from + 1 }, (_, offset) => {
			const value = from + offset;
			return {
				value,
				disabled:
					(min !== null && value < min) ||
					(max !== null && value > max)
			};
		});
	});

	protected readonly months = computed(() => {
		const year = this.shownYear();
		const min = this.minDay();
		const max = this.maxDay();
		return MONTH_SHORT_NAMES.map((short, index) => ({
			short,
			label: formatMonthLabel(new Date(year, index, 1)),
			disabled:
				(!!min && new Date(year, index + 1, 0) < min) ||
				(!!max && new Date(year, index, 1) > max)
		}));
	});

	protected readonly yearTabStop = computed(
		() => this.closestAllowedDay().getFullYear() - this.years()[0].value
	);
	protected readonly monthTabStop = computed(() => {
		const closest = this.closestAllowedDay();
		return closest.getFullYear() === this.shownYear()
			? closest.getMonth()
			: -1;
	});

	constructor() {
		afterRenderEffect({
			mixedReadWrite: () => {
				const shownIndex = this.shownYear() - this.years()[0].value;
				this.keepYearVisible(this.yearButtons()[shownIndex]);
			}
		});
	}

	focusShownMonth() {
		const target =
			this.monthButtons()[this.monthTabStop()] ??
			this.yearButtons()[this.yearTabStop()];
		target?.nativeElement.focus({ preventScroll: true });
	}

	protected optionClass(selected: boolean) {
		return selected ? SELECTED_OPTION_CLASS : IDLE_OPTION_CLASS;
	}

	protected chooseYear(year: number) {
		if (year === this.shownYear()) {
			return;
		}
		this.yearChosen.emit(this.allowedDayIn(year, this.shownMonthIndex()));
	}

	protected chooseMonth(monthIndex: number) {
		this.monthChosen.emit(this.allowedDayIn(this.shownYear(), monthIndex));
	}

	private allowedDayIn(year: number, monthIndex: number) {
		return clampDate(
			moveToMonth(this.month(), year, monthIndex),
			this.minDay(),
			this.maxDay()
		);
	}

	private keepYearVisible(button: ElementRef<HTMLElement> | undefined) {
		if (!button) {
			return;
		}
		const list = this.yearList().nativeElement;
		const { offsetTop, offsetHeight } = button.nativeElement;
		const alignedToTop = offsetTop - FOCUS_RING_INSET_PX;
		const alignedToBottom =
			offsetTop + offsetHeight + FOCUS_RING_INSET_PX - list.clientHeight;
		list.scrollTop = Math.min(
			Math.max(list.scrollTop, alignedToBottom),
			alignedToTop
		);
	}
}
