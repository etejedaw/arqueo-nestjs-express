import {
	afterRenderEffect,
	ChangeDetectionStrategy,
	Component,
	computed,
	type ElementRef,
	input,
	output,
	viewChildren
} from "@angular/core";
import { RouterLink } from "@angular/router";

import { type MonthRef, type Period } from "../../../../core/models";
import {
	compareMonths,
	isSameMonth,
	monthLabel,
	monthPath,
	nextMonth,
	shortMonthLabel
} from "../../../../shared/utils/month-calendar";
import { type StripMonth } from "./month-strip.model";

@Component({
	selector: "app-month-strip",
	imports: [RouterLink],
	template: `
		<nav aria-label="Meses" class="-mx-[var(--page-pad-x)]">
			<ul
				class="m-0 flex list-none gap-0.5 overflow-x-auto px-[var(--page-pad-x)] py-2 [scrollbar-width:none] [mask-image:linear-gradient(90deg,transparent,#000_24px,#000_calc(100%-24px),transparent)]"
			>
				@for (month of months(); track month.path) {
					<li class="flex-none">
						<a
							#monthLink
							class="flex min-h-[44px] min-w-16 flex-col items-center rounded-lg px-2.5 py-1.5 text-compact leading-tight text-fg-muted no-underline transition hover:bg-surface hover:text-fg aria-[current=page]:bg-brand-subtle aria-[current=page]:font-semibold aria-[current=page]:text-brand"
							[class.italic]="month.isProjection"
							[routerLink]="month.path"
							[attr.aria-current]="
								month.isCurrent ? 'page' : null
							"
							[attr.aria-label]="month.accessibleName"
						>
							{{ month.short }}
							<small class="text-caption">{{ month.year }}</small>
						</a>
					</li>
				}
				<li class="flex-none">
					<button
						type="button"
						class="flex min-h-[44px] min-w-16 items-center justify-center gap-1 rounded-lg border border-dashed border-line-hover px-2.5 text-compact text-fg-muted transition hover:border-brand hover:text-brand focus-visible:outline-2 focus-visible:outline-brand aria-busy:cursor-progress"
						[attr.aria-label]="'Crear ' + nextLabel()"
						[attr.aria-busy]="creating() || null"
						(click)="onCreate()"
					>
						<span
							aria-hidden="true"
							class="material-icons !text-base"
							>add</span
						>
						{{ nextShort() }}
					</button>
				</li>
			</ul>
		</nav>
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class MonthStrip {
	readonly periods = input.required<readonly Period[]>();
	readonly current = input.required<MonthRef>();
	readonly today = input.required<MonthRef>();
	readonly creating = input(false);
	readonly create = output<MonthRef>();

	private readonly links =
		viewChildren<ElementRef<HTMLAnchorElement>>("monthLink");

	protected readonly months = computed(() =>
		[...this.periods()].sort(compareMonths).map((period): StripMonth => {
			const isProjection = compareMonths(period, this.today()) > 0;
			const name = monthLabel(period);
			return {
				path: monthPath(period),
				short: shortMonthLabel(period),
				year: period.year,
				isCurrent: isSameMonth(period, this.current()),
				isProjection,
				accessibleName: isProjection ? `${name}, proyección` : name
			};
		})
	);

	private readonly next = computed(() => {
		const sorted = [...this.periods()].sort(compareMonths);
		const last = sorted.at(-1);
		return last ? nextMonth(last) : this.today();
	});

	protected readonly nextLabel = computed(() =>
		monthLabel(this.next()).toLowerCase()
	);
	protected readonly nextShort = computed(() => shortMonthLabel(this.next()));

	constructor() {
		afterRenderEffect({
			read: () => {
				const index = this.months().findIndex(month => month.isCurrent);
				this.links()[index]?.nativeElement.scrollIntoView({
					block: "nearest",
					inline: "center"
				});
			}
		});
	}

	protected onCreate() {
		if (this.creating()) {
			return;
		}
		this.create.emit(this.next());
	}
}
