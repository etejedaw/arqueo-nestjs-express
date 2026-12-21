import { HttpErrorResponse } from "@angular/common/http";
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

import {
	type CreateTransactionItemBody,
	type PropagatedTransaction,
	type Section,
	type SectionType,
	type Transaction,
	type TransactionItem,
	type TransactionScope
} from "../../../../core/models";
import { ToastService } from "../../../../core/services/toast";
import { apiErrorCode } from "../../../../core/utils/api-error";
import { reportHttpFailure } from "../../../../core/utils/http-failure";
import {
	UiButton,
	UiChipGroup,
	type UiChipOption,
	UiDialog,
	UiFieldError,
	UiFieldLabel,
	UiInput,
	UiSegmentedControl,
	type UiSegmentedOption,
	UiSwitch,
	UiTextarea
} from "../../../../shared/ui";
import {
	formatAmountText,
	parseAmountText,
	parseCountText
} from "../../../../shared/utils/amount-text";
import {
	DESCRIPTION_MAX_LENGTH,
	lacksLetterOrDigit
} from "../../../../shared/utils/description-rules";
import { shownError } from "../../../../shared/utils/field-error";
import { ItemDatePipe } from "../../../../shared/utils/item-date.pipe";
import { formatMoney } from "../../../../shared/utils/money";
import { MoneyPipe } from "../../../../shared/utils/money.pipe";
import {
	defaultDayIn,
	monthLabel
} from "../../../../shared/utils/month-calendar";
import { injectContactChoices } from "../../inject-contact-choices";
import { propagationNotice } from "../../propagation-notice";
import { leavesRest, shareValueError } from "../../share-choice";
import { TransactionItemsService } from "../../transaction-items";
import { TransactionsService } from "../../transactions";
import { ContactPicker } from "../contact-picker/contact-picker";
import { ItemForm } from "../item-form/item-form";
import {
	type EditedItem,
	type RowEditorData,
	type RowEditorResult,
	type RowFormModel,
	type RowRepeat,
	type RowShareMode
} from "./row-editor.model";
import {
	changesDebtor,
	createBody,
	initialRowModel,
	updateBody
} from "./row-form";

const NOTES_MAX_LENGTH = 2000;
const NOT_FOUND_STATUS = 404;
const CONTACT_NOT_FOUND_CODE = "CONTACT_NOT_FOUND";
const SAVE_FAILED_MESSAGE = "No se pudo guardar la fila. Inténtalo de nuevo.";
const ITEM_FAILED_MESSAGE = "No se pudo guardar el ítem. Inténtalo de nuevo.";

const REPEAT_OPTIONS: readonly UiSegmentedOption<RowRepeat>[] = [
	{ value: "once", label: "Una vez" },
	{ value: "monthly", label: "Repetir cada mes" },
	{ value: "installments", label: "En cuotas" }
];

const SCOPE_OPTIONS: readonly UiSegmentedOption<TransactionScope>[] = [
	{ value: "this", label: "Solo este mes" },
	{ value: "following", label: "Este y los siguientes" }
];

function shareLabelOf(section: Section | undefined): string {
	if (!section) {
		return "La de la sección";
	}
	const value =
		section.shareType === "fixed"
			? formatMoney(section.shareValue)
			: `${section.shareValue}%`;
	return `La de la sección (${value})`;
}

@Component({
	selector: "app-row-editor",
	imports: [
		ContactPicker,
		FormField,
		ItemDatePipe,
		ItemForm,
		MoneyPipe,
		UiButton,
		UiChipGroup,
		UiDialog,
		UiFieldError,
		UiFieldLabel,
		UiInput,
		UiSegmentedControl,
		UiSwitch,
		UiTextarea
	],
	templateUrl: "./row-editor.html",
	host: { class: "contents" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class RowEditor {
	private readonly dialogRef = injectDialogRef<
		RowEditorData,
		RowEditorResult
	>();
	private readonly transactions = inject(TransactionsService);
	private readonly items = inject(TransactionItemsService);
	private readonly toast = inject(ToastService);
	private readonly injector = inject(Injector);
	private readonly data = this.dialogRef.data;
	private changed = false;
	private repeatTouched = false;

	private readonly amountInput =
		viewChild<ElementRef<HTMLInputElement>>("amountInput");
	private readonly descriptionInput =
		viewChild.required<ElementRef<HTMLInputElement>>("descriptionInput");
	private readonly shareValueInput =
		viewChild<ElementRef<HTMLInputElement>>("shareValueInput");
	private readonly deleteButton = viewChild("deleteButton", {
		read: ElementRef<HTMLButtonElement>
	});
	private readonly confirmDeleteButton = viewChild("confirmDeleteButton", {
		read: ElementRef<HTMLButtonElement>
	});
	private readonly installmentNumberInput = viewChild<
		ElementRef<HTMLInputElement>
	>("installmentNumberInput");

	private readonly debtorAmountInput =
		viewChild<ElementRef<HTMLInputElement>>("debtorAmountInput");
	private readonly debtorFields =
		viewChild<ElementRef<HTMLFieldSetElement>>("debtorFields");

	protected readonly shownError = shownError;
	protected readonly repeatOptions = REPEAT_OPTIONS;
	protected readonly scopeOptions = SCOPE_OPTIONS;
	protected readonly isEditing = this.data.row !== null;
	protected readonly monthLabel = monthLabel(this.data.month);
	protected readonly row = signal<Transaction | null>(this.data.row);
	protected readonly contacts = injectContactChoices();
	protected readonly isSaving = signal(false);
	protected readonly confirmingDelete = signal(false);
	protected readonly scope = signal<TransactionScope>("this");
	protected readonly editedItem = signal<EditedItem>(null);
	protected readonly itemBusy = signal(false);
	protected readonly model = signal<RowFormModel>(initialRowModel(this.data));
	protected readonly defaultItemDate = defaultDayIn(this.data.month);

	protected readonly hasItems = computed(
		() => (this.row()?.items.length ?? 0) > 0
	);

	protected readonly rowForm = form(this.model, path => {
		required(path.amount, {
			message: "Escribe el monto.",
			when: () => !this.hasItems()
		});
		validate(path.amount, ({ value }) =>
			!this.hasItems() && value() && parseAmountText(value()) === null
				? {
						kind: "amount",
						message:
							"Escribe un monto entero en pesos, sin decimales."
					}
				: null
		);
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
		required(path.sectionId, { message: "Elige una sección." });
		validate(path.shareValue, ({ value, valueOf }) => {
			const mode = valueOf(path.shareMode);
			const message = shareValueError(
				mode === "section" ? null : mode,
				value()
			);
			return message ? { kind: "share", message } : null;
		});
		validate(path.installmentNumber, ({ value, valueOf }) => {
			if (this.isEditing || valueOf(path.repeat) !== "installments") {
				return null;
			}
			const number = parseCountText(value());
			const total = parseCountText(valueOf(path.installmentTotal));
			if (number === null || number < 1) {
				return {
					kind: "installment",
					message: "Escribe el número de la cuota, desde 1."
				};
			}
			if (total !== null && number > total) {
				return {
					kind: "installment",
					message: "La cuota no puede pasar del total."
				};
			}
			return null;
		});
		validate(path.installmentTotal, ({ value, valueOf }) => {
			if (this.isEditing || valueOf(path.repeat) !== "installments") {
				return null;
			}
			const total = parseCountText(value());
			return total === null || total < 1
				? {
						kind: "installment",
						message: "Escribe cuántas cuotas son en total."
					}
				: null;
		});
		validate(path.debtorContactId, ({ value }) =>
			this.sendsDebtor() && !value()
				? {
						kind: "debtor",
						message: "Elige quién devuelve parte de la cuota."
					}
				: null
		);
		validate(path.debtorAmount, ({ value }) =>
			this.sendsDebtor() && (parseAmountText(value()) ?? 0) <= 0
				? {
						kind: "debtor",
						message:
							"Escribe un monto entero en pesos, mayor que 0."
					}
				: null
		);
		validate(path.debtorSectionId, ({ value }) =>
			this.sendsDebtor() && !value()
				? {
						kind: "debtor",
						message: "Elige una sección de ingreso."
					}
				: null
		);
		maxLength(path.notes, NOTES_MAX_LENGTH, {
			message: "Usa como máximo 2000 caracteres."
		});
	});

	protected readonly selectedSection = computed(() =>
		this.data.sections.find(
			section => section.id === this.model().sectionId
		)
	);

	private readonly isExpense = computed(
		() => this.selectedSection()?.type === "expense"
	);

	private readonly hasRest = computed(() => {
		const row = this.row();
		if (row && this.hasItems()) {
			return row.items.some(item => item.myShare !== item.amount);
		}
		const { shareMode, shareValue } = this.model();
		if (shareMode !== "section") {
			return leavesRest(shareMode, shareValue);
		}
		const section = this.selectedSection();
		return (
			!!section &&
			leavesRest(section.shareType, String(section.shareValue))
		);
	});

	protected readonly offersSplit = computed(
		() =>
			this.isExpense() &&
			(this.hasRest() ||
				this.model().splitContactId !== "" ||
				!!this.row()?.splitContactId)
	);

	protected readonly inheritedSplitLabel = computed(() => {
		const inheritedId = this.selectedSection()?.defaultContactId;
		if (!inheritedId) {
			return "Nadie, como la sección";
		}
		const name = this.contacts.nameOf(inheritedId);
		return name ? `${name}, como la sección` : "El de la sección";
	});

	protected readonly offersDebtor = computed(() => {
		const row = this.row();
		if (row?.debtor) {
			return true;
		}
		const isInstallment = row
			? row.installment !== null
			: this.model().repeat === "installments";
		return isInstallment && this.isExpense();
	});

	private readonly submittedModel = computed((): RowFormModel => {
		const model = this.model();
		const movesToIncome =
			!this.isExpense() && model.sectionId !== this.row()?.sectionId;
		return {
			...model,
			splitContactId: movesToIncome ? "" : model.splitContactId,
			hasDebtor: model.hasDebtor && this.offersDebtor()
		};
	});

	private readonly sendsDebtor = computed(() => {
		const model = this.submittedModel();
		return model.hasDebtor && changesDebtor(model, this.row());
	});

	protected readonly debtorHint = computed(() => {
		const { hasDebtor, description, debtorContactId } = this.model();
		const name = this.contacts.nameOf(debtorContactId);
		if (!hasDebtor || !name || !description.trim()) {
			return "Se anota como un ingreso aparte, con el mismo número de cuota.";
		}
		return `Se anota como el ingreso “${description.trim()} ${name}”, con el mismo número de cuota.`;
	});

	protected readonly shareOptions = computed(
		(): readonly UiSegmentedOption<RowShareMode>[] => [
			{ value: "section", label: shareLabelOf(this.selectedSection()) },
			{ value: "percent", label: "Porcentaje" },
			{ value: "fixed", label: "Monto fijo" }
		]
	);

	protected readonly expenseOptions = this.sectionOptions("expense");
	protected readonly incomeOptions = this.sectionOptions("income");

	protected readonly amountHint = computed(() => {
		const row = this.row();
		if (row && this.hasItems()) {
			const count = row.items.length;
			return count === 1
				? "Es la suma de su ítem."
				: `Es la suma de sus ${count} ítems.`;
		}
		const amount = parseAmountText(this.model().amount);
		return amount === null
			? "Entero en pesos, sin decimales."
			: formatMoney(amount);
	});

	protected readonly seriesQuestion = computed(() => {
		const row = this.row();
		if (!row?.series) {
			return null;
		}
		if (row.installment) {
			return `Es la cuota ${row.installment.number} de ${row.installment.total}. ¿El cambio aplica solo a este mes o también a las cuotas siguientes ya creadas?`;
		}
		return "Esta fila se repite cada mes. ¿El cambio aplica solo a este mes o también a los meses siguientes ya creados?";
	});

	protected readonly stopRepeatingLabel = computed(() =>
		this.row()?.series?.kind === "installment"
			? "Cortar las cuotas aquí"
			: "Dejar de repetir"
	);
	protected readonly stopRepeatingHint = computed(() =>
		this.row()?.series?.kind === "installment"
			? "Se borran las cuotas de los meses siguientes."
			: "Se borran las filas de esta serie en los meses siguientes."
	);

	protected readonly canStopRepeating = computed(() => {
		const series = this.row()?.series;
		return !!series && series.endedAt === null;
	});

	protected readonly deleteQuestion = computed(() =>
		this.row()?.series && this.scope() === "following"
			? "¿Eliminar esta fila y las de los meses siguientes?"
			: "¿Eliminar esta fila?"
	);

	constructor() {
		afterNextRender({
			write: () => {
				const target = this.isEditing
					? this.descriptionInput()
					: this.amountInput();
				target?.nativeElement.focus();
			}
		});
	}

	protected sectionValue(type: SectionType): readonly string[] {
		const section = this.selectedSection();
		return section?.type === type ? [section.id] : [];
	}

	protected chooseSection(values: readonly string[]) {
		const sectionId = values[0];
		if (!sectionId) {
			return;
		}
		this.rowForm.sectionId().value.set(sectionId);
		this.rowForm.sectionId().markAsTouched();
		if (!this.isEditing && !this.repeatTouched) {
			const section = this.selectedSection();
			this.rowForm
				.repeat()
				.value.set(section?.recurringByDefault ? "monthly" : "once");
		}
	}

	protected chooseShareMode(mode: RowShareMode) {
		this.rowForm.shareMode().value.set(mode);
	}

	protected chooseRepeat(repeat: RowRepeat) {
		this.repeatTouched = true;
		this.rowForm.repeat().value.set(repeat);
	}

	protected chooseContact(contactId: string) {
		this.rowForm.contactId().value.set(contactId);
	}

	protected chooseSplitContact(contactId: string) {
		this.rowForm.splitContactId().value.set(contactId);
	}

	protected chooseHasDebtor(hasDebtor: boolean) {
		this.rowForm.hasDebtor().value.set(hasDebtor);
	}

	protected chooseDebtorContact(contactId: string) {
		this.rowForm.debtorContactId().value.set(contactId);
	}

	protected chooseDebtorSection([sectionId]: readonly string[]) {
		this.rowForm.debtorSectionId().value.set(sectionId);
	}

	protected chooseStopRepeating(stop: boolean) {
		this.rowForm.stopRepeating().value.set(stop);
	}

	protected onSubmit(event: Event) {
		event.preventDefault();
		if (this.isSaving() || this.editedItem() !== null) {
			return;
		}
		if (this.rowForm().invalid()) {
			this.rowForm().markAsTouched();
			this.focusFirstInvalid();
			return;
		}
		const row = this.row();
		if (row) {
			this.update(row);
		} else {
			this.create();
		}
	}

	protected askDelete() {
		this.confirmingDelete.set(true);
		this.focusAfterRender(() => this.confirmDeleteButton());
	}

	protected keepRow() {
		this.confirmingDelete.set(false);
		this.focusAfterRender(() => this.deleteButton());
	}

	protected deleteRow() {
		const row = this.row();
		if (!row || this.isSaving()) {
			return;
		}
		this.isSaving.set(true);
		this.transactions
			.remove(this.data.month, row.id, this.scope())
			.subscribe({
				next: () => {
					this.changed = true;
					this.close();
				},
				error: (error: unknown) => this.failSaving(error)
			});
	}

	protected editItem(item: TransactionItem) {
		this.editedItem.set(item);
	}

	protected addItem() {
		this.editedItem.set("new");
	}

	protected stopEditingItem() {
		this.editedItem.set(null);
	}

	protected saveItem(body: CreateTransactionItemBody) {
		const row = this.row();
		const edited = this.editedItem();
		if (!row || edited === null || this.itemBusy()) {
			return;
		}
		this.itemBusy.set(true);
		const request =
			edited === "new"
				? this.items.create(this.data.month, row.id, body)
				: this.items.update(this.data.month, row.id, edited.id, body);
		request.subscribe({
			next: updated => this.applyItemChange(updated),
			error: (error: unknown) => this.failItem(error)
		});
	}

	protected removeItem() {
		const row = this.row();
		const edited = this.editedItem();
		if (!row || edited === null || edited === "new" || this.itemBusy()) {
			return;
		}
		this.itemBusy.set(true);
		this.items.remove(this.data.month, row.id, edited.id).subscribe({
			next: () => this.refetchRow(row.id),
			error: (error: unknown) => this.failItem(error)
		});
	}

	protected dismiss() {
		if (this.isSaving()) {
			return;
		}
		this.close();
	}

	private sectionOptions(type: SectionType): readonly UiChipOption[] {
		return this.data.sections
			.filter(section => section.type === type)
			.map(section => ({ value: section.id, label: section.name }));
	}

	private create() {
		this.save(
			this.transactions.create(
				this.data.month,
				createBody(this.submittedModel())
			)
		);
	}

	private update(row: Transaction) {
		const body = updateBody(this.submittedModel(), row);
		if (Object.keys(body).length === 0) {
			this.close();
			return;
		}
		this.save(
			this.transactions.update(
				this.data.month,
				row.id,
				body,
				this.scope()
			)
		);
	}

	private save(request: Observable<PropagatedTransaction>) {
		this.isSaving.set(true);
		request.subscribe({
			next: saved => {
				const notice = propagationNotice(saved.propagation);
				if (notice) {
					this.toast.warning(notice);
				}
				this.changed = true;
				this.close();
			},
			error: (error: unknown) => this.failSaving(error)
		});
	}

	private failSaving(error: unknown) {
		this.isSaving.set(false);
		reportHttpFailure(this.toast, error, SAVE_FAILED_MESSAGE);
		if (apiErrorCode(error) === CONTACT_NOT_FOUND_CODE) {
			this.contacts.reload();
			return;
		}
		if (isNotFound(error)) {
			this.changed = true;
			this.close();
		}
	}

	private applyItemChange(updated: Transaction) {
		this.itemBusy.set(false);
		this.changed = true;
		this.row.set(updated);
		this.rowForm.amount().value.set(formatAmountText(updated.amount));
		this.editedItem.set(null);
	}

	private refetchRow(id: string) {
		this.transactions.list(this.data.month).subscribe({
			next: rows => {
				const updated = rows.find(row => row.id === id);
				if (updated) {
					this.applyItemChange(updated);
					return;
				}
				this.changed = true;
				this.close();
			},
			error: (error: unknown) => this.failItem(error)
		});
	}

	private failItem(error: unknown) {
		this.itemBusy.set(false);
		reportHttpFailure(this.toast, error, ITEM_FAILED_MESSAGE);
		if (isNotFound(error)) {
			const row = this.row();
			this.changed = true;
			if (row) {
				this.refetchRow(row.id);
			}
		}
	}

	private focusAfterRender(
		target: () => ElementRef<HTMLButtonElement> | undefined
	) {
		afterNextRender(
			{ write: () => target()?.nativeElement.focus() },
			{ injector: this.injector }
		);
	}

	private close() {
		this.dialogRef.close({ changed: this.changed });
	}

	private focusFirstInvalid() {
		const field = this.rowForm;
		if (field.amount().invalid()) {
			this.amountInput()?.nativeElement.focus();
		} else if (field.description().invalid()) {
			this.descriptionInput().nativeElement.focus();
		} else if (field.shareValue().invalid()) {
			this.shareValueInput()?.nativeElement.focus();
		} else if (
			field.installmentNumber().invalid() ||
			field.installmentTotal().invalid()
		) {
			this.installmentNumberInput()?.nativeElement.focus();
		} else if (
			field.debtorContactId().invalid() ||
			field.debtorSectionId().invalid()
		) {
			this.debtorFields()?.nativeElement.focus();
		} else if (field.debtorAmount().invalid()) {
			this.debtorAmountInput()?.nativeElement.focus();
		}
	}
}

function isNotFound(error: unknown): boolean {
	return (
		error instanceof HttpErrorResponse && error.status === NOT_FOUND_STATUS
	);
}
