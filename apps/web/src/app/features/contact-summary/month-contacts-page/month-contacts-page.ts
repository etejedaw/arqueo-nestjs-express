import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject
} from "@angular/core";
import { rxResource } from "@angular/core/rxjs-interop";
import { RouterLink } from "@angular/router";

import { UiEmptyState, UiEyebrow, UiSkeleton } from "../../../shared/ui";
import { MoneyPipe } from "../../../shared/utils/money.pipe";
import {
	monthContactsPath,
	monthLabel,
	monthPath
} from "../../../shared/utils/month-calendar";
import { LoadFailure } from "../components/load-failure/load-failure";
import { ContactSummaryService } from "../contact-summary";
import { injectRouteMonth } from "../inject-route-month";
import { loadProblem } from "../load-problem";

@Component({
	selector: "app-month-contacts-page",
	imports: [
		LoadFailure,
		MoneyPipe,
		RouterLink,
		UiEmptyState,
		UiEyebrow,
		UiSkeleton
	],
	templateUrl: "./month-contacts-page.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class MonthContactsPage {
	private readonly summariesService = inject(ContactSummaryService);

	protected readonly month = injectRouteMonth();
	protected readonly label = computed(() => monthLabel(this.month()));
	protected readonly monthPath = computed(() => monthPath(this.month()));
	protected readonly contactsPath = computed(() =>
		monthContactsPath(this.month())
	);
	protected readonly summaries = rxResource({
		params: () => this.month(),
		stream: ({ params }) => this.summariesService.list(params)
	});
	protected readonly problem = computed(() =>
		loadProblem(this.summaries.error())
	);
	protected readonly failedHeading = computed(
		() => `No pudimos cargar los contactos de ${this.label().toLowerCase()}`
	);
	protected readonly placeholders = [0, 1, 2];

	protected retry() {
		this.summaries.reload();
	}
}
