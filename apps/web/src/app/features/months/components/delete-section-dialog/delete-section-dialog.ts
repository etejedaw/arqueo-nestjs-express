import { HttpErrorResponse } from "@angular/common/http";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	signal
} from "@angular/core";
import { injectDialogRef } from "ng-primitives/dialog";

import { ToastService } from "../../../../core/services/toast";
import { apiErrorCode } from "../../../../core/utils/api-error";
import { reportHttpFailure } from "../../../../core/utils/http-failure";
import { UiButton, UiDialog } from "../../../../shared/ui";
import { monthName } from "../../../../shared/utils/month-calendar";
import { SectionsService } from "../../sections";
import {
	type DeleteSectionData,
	type DeleteSectionResult
} from "./delete-section-dialog.model";

const NOT_FOUND_STATUS = 404;
const DELETE_FAILED_MESSAGE =
	"No se pudo eliminar la sección. Inténtalo de nuevo.";

@Component({
	selector: "app-delete-section-dialog",
	imports: [UiButton, UiDialog],
	template: `
		<ui-dialog
			[heading]="'Eliminar ' + data.section.name"
			icon="delete"
			tone="danger"
			size="sm"
			[flush]="true"
			[subheading]="subheading()"
			[dismissible]="!isDeleting()"
			(closed)="dismiss()"
		>
			<ng-container dialogFooter>
				@if (hasRows()) {
					<button uiButton type="button" (click)="dismiss()">
						Entendido
					</button>
				} @else {
					<button
						uiButton
						variant="ghost"
						type="button"
						(click)="dismiss()"
					>
						Cancelar
					</button>
					<button
						uiButton
						variant="danger"
						type="button"
						[attr.aria-busy]="isDeleting() || null"
						(click)="confirm()"
					>
						{{ isDeleting() ? "Eliminando…" : "Eliminar sección" }}
					</button>
				}
			</ng-container>
		</ui-dialog>
	`,
	host: { class: "contents" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class DeleteSectionDialog {
	private readonly dialogRef = injectDialogRef<
		DeleteSectionData,
		DeleteSectionResult
	>();
	private readonly sections = inject(SectionsService);
	private readonly toast = inject(ToastService);

	protected readonly data = this.dialogRef.data;
	protected readonly isDeleting = signal(false);
	protected readonly hasRows = signal(this.data.rowCount > 0);

	protected readonly subheading = computed(() => {
		if (this.hasRows()) {
			return `Todavía tiene filas en ${monthName(this.data.month)}. Hay que vaciarla primero: mueve sus filas a otra sección o elimínalas, y después vuelve a eliminarla.`;
		}
		return `Se quita solo de ${monthName(this.data.month)} ${this.data.month.year}. Los otros meses la conservan y crearla de nuevo con el mismo nombre la reconecta con su historia.`;
	});

	protected confirm() {
		if (this.isDeleting()) {
			return;
		}
		this.isDeleting.set(true);
		this.sections.remove(this.data.month, this.data.section.id).subscribe({
			next: () => this.dialogRef.close({ deleted: true }),
			error: (error: unknown) => {
				this.isDeleting.set(false);
				if (apiErrorCode(error) === "SECTION_NOT_EMPTY") {
					this.hasRows.set(true);
					return;
				}
				reportHttpFailure(this.toast, error, DELETE_FAILED_MESSAGE);
				if (
					error instanceof HttpErrorResponse &&
					error.status === NOT_FOUND_STATUS
				) {
					this.dialogRef.close({ deleted: true });
				}
			}
		});
	}

	protected dismiss() {
		if (this.isDeleting()) {
			return;
		}
		this.dialogRef.close({ deleted: false });
	}
}
