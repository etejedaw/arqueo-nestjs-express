import { HttpErrorResponse } from "@angular/common/http";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	signal
} from "@angular/core";
import { rxResource, toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";

import {
	type MonthRef,
	type SectionType,
	type Transaction
} from "../../../core/models";
import { DialogService } from "../../../core/services/dialog";
import { ToastService } from "../../../core/services/toast";
import { reportHttpFailure } from "../../../core/utils/http-failure";
import { UiButton, UiEmptyState } from "../../../shared/ui";
import { SignedMoneyPipe } from "../../../shared/utils/money.pipe";
import {
	currentMonth,
	isSameMonth,
	monthContactsPath,
	monthLabel,
	monthPath,
	parseMonth
} from "../../../shared/utils/month-calendar";
import { DeleteSectionDialog } from "../components/delete-section-dialog/delete-section-dialog";
import {
	type DeleteSectionData,
	type DeleteSectionResult
} from "../components/delete-section-dialog/delete-section-dialog.model";
import { MissingMonth } from "../components/missing-month/missing-month";
import { MonthHero } from "../components/month-hero/month-hero";
import { MonthSkeleton } from "../components/month-skeleton/month-skeleton";
import { MonthStrip } from "../components/month-strip/month-strip";
import { RowEditor } from "../components/row-editor/row-editor";
import {
	type RowEditorData,
	type RowEditorResult
} from "../components/row-editor/row-editor.model";
import { SectionCard } from "../components/section-card/section-card";
import { type SectionCardAction } from "../components/section-card/section-card.model";
import { SectionEditor } from "../components/section-editor/section-editor";
import {
	type SectionEditorData,
	type SectionEditorResult
} from "../components/section-editor/section-editor.model";
import { injectMonthData } from "../inject-month-data";
import { injectPaidToggle } from "../inject-paid-toggle";
import { type SectionCard as SectionCardData } from "../month-view.model";
import { PeriodsService } from "../periods";

const CONFLICT_STATUS = 409;
const CREATE_MONTH_FAILED_MESSAGE =
	"No se pudo crear el mes. Inténtalo de nuevo.";

@Component({
	selector: "app-month-page",
	imports: [
		MissingMonth,
		MonthHero,
		MonthSkeleton,
		MonthStrip,
		RouterLink,
		SectionCard,
		SignedMoneyPipe,
		UiButton,
		UiEmptyState
	],
	templateUrl: "./month-page.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class MonthPage {
	private readonly router = inject(Router);
	private readonly dialogs = inject(DialogService);
	private readonly periodsService = inject(PeriodsService);
	private readonly toast = inject(ToastService);
	private readonly params = toSignal(inject(ActivatedRoute).paramMap, {
		requireSync: true
	});

	protected readonly today = currentMonth();
	protected readonly month = computed<MonthRef>(
		() =>
			parseMonth(this.params().get("year"), this.params().get("month")) ??
			this.today
	);
	protected readonly label = computed(() => monthLabel(this.month()));
	protected readonly contactsPath = computed(() =>
		monthContactsPath(this.month())
	);
	protected readonly periods = rxResource({
		stream: () => this.periodsService.list()
	});
	protected readonly data = injectMonthData(this.month);
	protected readonly paid = injectPaidToggle({
		month: this.month,
		rows: computed(() => this.data.view()?.rows),
		saved: () => this.data.reload()
	});
	protected readonly creatingMonth = signal<MonthRef | null>(null);
	protected readonly isCreatingThisMonth = computed(() => {
		const creating = this.creatingMonth();
		return creating !== null && isSameMonth(creating, this.month());
	});
	protected readonly canAddRows = computed(
		() => (this.data.view()?.sections.length ?? 0) > 0
	);

	protected createMonth(month: MonthRef) {
		if (this.creatingMonth()) {
			return;
		}
		this.creatingMonth.set(month);
		this.periodsService.create(month).subscribe({
			next: () => this.afterMonthCreated(month),
			error: (error: unknown) => {
				reportHttpFailure(
					this.toast,
					error,
					CREATE_MONTH_FAILED_MESSAGE
				);
				if (
					error instanceof HttpErrorResponse &&
					error.status === CONFLICT_STATUS
				) {
					this.afterMonthCreated(month);
					return;
				}
				this.creatingMonth.set(null);
			}
		});
	}

	protected openNewRow(sectionId: string | null = null) {
		this.openRowEditor(null, sectionId);
	}

	protected openRow(row: Transaction) {
		this.openRowEditor(row, row.sectionId);
	}

	protected openNewSection(type: SectionType = "expense") {
		const view = this.data.view();
		if (!view) {
			return;
		}
		this.dialogs
			.open<SectionEditorData, SectionEditorResult>(SectionEditor, {
				data: {
					month: this.month(),
					section: null,
					type,
					sections: view.sections
				}
			})
			.afterClosed.subscribe(result => this.reloadIf(result?.changed));
	}

	protected onCardAction(card: SectionCardData, action: SectionCardAction) {
		const view = this.data.view();
		if (!view) {
			return;
		}
		if (action === "edit") {
			this.dialogs
				.open<SectionEditorData, SectionEditorResult>(SectionEditor, {
					data: {
						month: this.month(),
						section: card.section,
						type: card.section.type,
						sections: view.sections
					}
				})
				.afterClosed.subscribe(result =>
					this.reloadIf(result?.changed)
				);
			return;
		}
		this.dialogs
			.open<DeleteSectionData, DeleteSectionResult>(DeleteSectionDialog, {
				data: {
					month: this.month(),
					section: card.section,
					rowCount: card.summary.rowCount
				}
			})
			.afterClosed.subscribe(result => this.reloadIf(result?.deleted));
	}

	protected retry() {
		this.data.reload();
	}

	private openRowEditor(row: Transaction | null, sectionId: string | null) {
		const view = this.data.view();
		if (!view) {
			return;
		}
		this.dialogs
			.open<RowEditorData, RowEditorResult>(RowEditor, {
				data: {
					month: this.month(),
					sections: view.sections,
					row,
					sectionId
				}
			})
			.afterClosed.subscribe(result => this.reloadIf(result?.changed));
	}

	private reloadIf(changed: boolean | undefined) {
		if (changed) {
			this.data.reload();
		}
	}

	private afterMonthCreated(month: MonthRef) {
		this.creatingMonth.set(null);
		this.periods.reload();
		if (isSameMonth(month, this.month())) {
			this.data.reload();
			return;
		}
		void this.router.navigateByUrl(monthPath(month));
	}
}
