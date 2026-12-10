import { computed, Directive } from "@angular/core";
import {
	NgpDatePickerRowRender,
	NgpDatePickerRowRenderToken
} from "ng-primitives/date-picker";
import { injectDateAdapter } from "ng-primitives/date-time";

const FIXED_WEEKS = 6;
const DAYS_PER_WEEK = 7;

@Directive({
	selector: "[uiCalendarFixedWeeks]",
	providers: [
		{
			provide: NgpDatePickerRowRenderToken,
			useExisting: UiCalendarFixedWeeks
		}
	]
})
export class UiCalendarFixedWeeks extends NgpDatePickerRowRender<Date> {
	private readonly fixedWeeksAdapter = injectDateAdapter<Date>();

	protected override readonly weeks = computed(() => {
		const [gridStart] = this.days();
		return Array.from({ length: FIXED_WEEKS }, (_, week) =>
			Array.from({ length: DAYS_PER_WEEK }, (_, day) =>
				this.fixedWeeksAdapter.add(gridStart, {
					days: week * DAYS_PER_WEEK + day
				})
			)
		);
	});
}
