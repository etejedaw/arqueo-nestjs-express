import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	ElementRef,
	inject,
	Injector,
	signal,
	viewChild
} from "@angular/core";
import {
	form,
	FormField,
	maxLength,
	required,
	validate
} from "@angular/forms/signals";
import { injectDialogRef } from "ng-primitives/dialog";
import { type Observable } from "rxjs";

import { ToastService } from "../../../../core/services/toast";
import { reportHttpFailure } from "../../../../core/utils/http-failure";
import {
	UiButton,
	UiDialog,
	UiFieldError,
	UiFieldLabel,
	UiInput,
	UiSegmentedControl,
	type UiSegmentedOption
} from "../../../../shared/ui";
import {
	DESCRIPTION_MAX_LENGTH,
	lacksLetterOrDigit
} from "../../../../shared/utils/description-rules";
import { shownError } from "../../../../shared/utils/field-error";
import { formatSignedMoney } from "../../../../shared/utils/money";
import { monthLabel } from "../../../../shared/utils/month-calendar";
import { AdjustmentsService } from "../../adjustments";
import { isMissingMonth, isNotFound } from "../../load-problem";
import {
	type AdjustmentDirection,
	type AdjustmentEditorData,
	type AdjustmentEditorResult,
	type AdjustmentFormModel
} from "./adjustment-editor.model";
import {
	adjustmentAmountError,
	createBody,
	initialAdjustmentModel,
	signedAmount,
	updateBody
} from "./adjustment-form";

const SAVE_FAILED_MESSAGE = "No se pudo guardar el ajuste. Inténtalo de nuevo.";
const DELETE_FAILED_MESSAGE =
	"No se pudo eliminar el ajuste. Inténtalo de nuevo.";
const ADJUSTMENT_GONE_MESSAGE = "El ajuste ya no existe.";
const CONTACT_UNAVAILABLE_MESSAGE =
	"El contacto está desactivado o ya no existe, así que no recibe ajustes nuevos.";

const DIRECTION_OPTIONS: readonly UiSegmentedOption<AdjustmentDirection>[] = [
	{ value: "add", label: "Suma (+)" },
	{ value: "subtract", label: "Resta (−)" }
];

@Component({
	selector: "app-adjustment-editor",
	imports: [
		FormField,
		UiButton,
		UiDialog,
		UiFieldError,
		UiFieldLabel,
		UiInput,
		UiSegmentedControl
	],
	templateUrl: "./adjustment-editor.html",
	host: { class: "contents" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdjustmentEditor {
	private readonly dialogRef = injectDialogRef<
		AdjustmentEditorData,
		AdjustmentEditorResult
	>();
	private readonly adjustments = inject(AdjustmentsService);
	private readonly toast = inject(ToastService);
	private readonly injector = inject(Injector);
	private readonly data = this.dialogRef.data;

	private readonly amountInput =
		viewChild.required<ElementRef<HTMLInputElement>>("amountInput");
	private readonly descriptionInput =
		viewChild.required<ElementRef<HTMLInputElement>>("descriptionInput");
	private readonly deleteButton = viewChild("deleteButton", {
		read: ElementRef<HTMLButtonElement>
	});
	private readonly confirmDeleteButton = viewChild("confirmDeleteButton", {
		read: ElementRef<HTMLButtonElement>
	});

	protected readonly shownError = shownError;
	protected readonly directionOptions = DIRECTION_OPTIONS;
	protected readonly isEditing = this.data.adjustment !== null;
	protected readonly eyebrow = `${this.data.contact.name} · ${monthLabel(this.data.month)}`;
	protected readonly isSaving = signal(false);
	protected readonly confirmingDelete = signal(false);
	protected readonly model = signal<AdjustmentFormModel>(
		initialAdjustmentModel(this.data.adjustment)
	);

	protected readonly adjustmentForm = form(this.model, path => {
		required(path.amount, { message: "Escribe el monto." });
		validate(path.amount, ({ value }) => {
			const message = adjustmentAmountError(value());
			return message ? { kind: "amount", message } : null;
		});
		required(path.description, { message: "Escribe una descripción." });
		maxLength(path.description, DESCRIPTION_MAX_LENGTH, {
			message: "Usa como máximo 200 caracteres."
		});
		validate(path.description, ({ value }) =>
			lacksLetterOrDigit(value())
				? {
						kind: "text",
						message: "Usa al menos una letra o un número."
					}
				: null
		);
	});

	protected readonly amountHint = computed(() => {
		const amount = signedAmount(this.model());
		return amount === null
			? "Entero en pesos, sin decimales."
			: `${formatSignedMoney(amount, "income")} en el total de ${this.data.contact.name}.`;
	});

	constructor() {
		afterNextRender({
			write: () => this.amountInput().nativeElement.focus()
		});
	}

	protected chooseDirection(direction: AdjustmentDirection) {
		this.adjustmentForm.direction().value.set(direction);
	}

	protected onSubmit(event: Event) {
		event.preventDefault();
		if (this.isSaving()) {
			return;
		}
		if (this.adjustmentForm().invalid()) {
			this.adjustmentForm().markAsTouched();
			this.focusFirstInvalid();
			return;
		}
		const { month, contact, adjustment } = this.data;
		if (!adjustment) {
			this.send(
				this.adjustments.create(
					month,
					createBody(this.model(), contact.id)
				),
				SAVE_FAILED_MESSAGE
			);
			return;
		}
		const body = updateBody(this.model(), adjustment);
		if (Object.keys(body).length === 0) {
			this.dialogRef.close({ changed: false });
			return;
		}
		this.send(
			this.adjustments.update(month, adjustment.id, body),
			SAVE_FAILED_MESSAGE
		);
	}

	protected askDelete() {
		this.confirmingDelete.set(true);
		this.focusAfterRender(() => this.confirmDeleteButton());
	}

	protected keepAdjustment() {
		this.confirmingDelete.set(false);
		this.focusAfterRender(() => this.deleteButton());
	}

	protected deleteAdjustment() {
		const { month, adjustment } = this.data;
		if (!adjustment || this.isSaving()) {
			return;
		}
		this.send(
			this.adjustments.remove(month, adjustment.id),
			DELETE_FAILED_MESSAGE
		);
	}

	protected dismiss() {
		if (this.isSaving()) {
			return;
		}
		this.dialogRef.close({ changed: false });
	}

	private send(request: Observable<unknown>, failedMessage: string) {
		this.isSaving.set(true);
		request.subscribe({
			next: () => this.dialogRef.close({ changed: true }),
			error: (error: unknown) => this.fail(error, failedMessage)
		});
	}

	private fail(error: unknown, failedMessage: string) {
		this.isSaving.set(false);
		if (!isNotFound(error)) {
			reportHttpFailure(this.toast, error, failedMessage);
			return;
		}
		if (isMissingMonth(error)) {
			reportHttpFailure(this.toast, error, failedMessage);
		} else {
			this.toast.error(
				this.isEditing
					? ADJUSTMENT_GONE_MESSAGE
					: CONTACT_UNAVAILABLE_MESSAGE
			);
		}
		this.dialogRef.close({ changed: true });
	}

	private focusAfterRender(
		target: () => ElementRef<HTMLButtonElement> | undefined
	) {
		afterNextRender(
			{ write: () => target()?.nativeElement.focus() },
			{ injector: this.injector }
		);
	}

	private focusFirstInvalid() {
		const target = this.adjustmentForm.amount().invalid()
			? this.amountInput()
			: this.descriptionInput();
		target.nativeElement.focus();
	}
}
