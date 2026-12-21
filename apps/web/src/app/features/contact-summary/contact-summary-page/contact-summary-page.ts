import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject
} from "@angular/core";
import { rxResource, toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, RouterLink } from "@angular/router";

import { type ContactSummaryAdjustment } from "../../../core/models";
import { DialogService } from "../../../core/services/dialog";
import { UiEyebrow } from "../../../shared/ui";
import { MoneyPipe, SignedMoneyPipe } from "../../../shared/utils/money.pipe";
import {
	monthContactsPath,
	monthLabel
} from "../../../shared/utils/month-calendar";
import { AdjustmentEditor } from "../components/adjustment-editor/adjustment-editor";
import {
	type AdjustmentEditorData,
	type AdjustmentEditorResult
} from "../components/adjustment-editor/adjustment-editor.model";
import { AdjustmentLine } from "../components/adjustment-line/adjustment-line";
import { LoadFailure } from "../components/load-failure/load-failure";
import { SummaryGroup } from "../components/summary-group/summary-group";
import { SummaryLine } from "../components/summary-line/summary-line";
import { SummarySkeleton } from "../components/summary-skeleton/summary-skeleton";
import { ContactSummaryService } from "../contact-summary";
import { injectRouteMonth } from "../inject-route-month";
import { loadProblem } from "../load-problem";

@Component({
	selector: "app-contact-summary-page",
	imports: [
		AdjustmentLine,
		LoadFailure,
		MoneyPipe,
		RouterLink,
		SignedMoneyPipe,
		SummaryGroup,
		SummaryLine,
		SummarySkeleton,
		UiEyebrow
	],
	templateUrl: "./contact-summary-page.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ContactSummaryPage {
	private readonly dialogs = inject(DialogService);
	private readonly summaryService = inject(ContactSummaryService);
	private readonly params = toSignal(inject(ActivatedRoute).paramMap, {
		requireSync: true
	});

	protected readonly month = injectRouteMonth();
	protected readonly contactId = computed(
		() => this.params().get("contactId") ?? ""
	);
	protected readonly label = computed(() => monthLabel(this.month()));
	protected readonly contactsPath = computed(() =>
		monthContactsPath(this.month())
	);
	protected readonly summary = rxResource({
		params: () => ({ month: this.month(), contactId: this.contactId() }),
		stream: ({ params }) =>
			this.summaryService.get(params.month, params.contactId)
	});
	protected readonly problem = computed(() =>
		loadProblem(this.summary.error())
	);

	protected openAdjustment(adjustment: ContactSummaryAdjustment | null) {
		if (!this.summary.hasValue()) {
			return;
		}
		this.dialogs
			.open<AdjustmentEditorData, AdjustmentEditorResult>(
				AdjustmentEditor,
				{
					data: {
						month: this.month(),
						contact: this.summary.value().contact,
						adjustment
					}
				}
			)
			.afterClosed.subscribe(result => {
				if (result?.changed) {
					this.summary.reload();
				}
			});
	}

	protected retry() {
		this.summary.reload();
	}
}
