import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	ElementRef,
	inject,
	Injector,
	input,
	linkedSignal,
	output,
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

import {
	type CreateTransactionItemBody,
	type ShareType,
	type TransactionItem
} from "../../../../core/models";
import {
	UiButton,
	UiDatePicker,
	UiFieldError,
	UiFieldLabel,
	UiInput,
	UiSegmentedControl,
	type UiSegmentedOption
} from "../../../../shared/ui";
import {
	formatAmountText,
	parseAmountText
} from "../../../../shared/utils/amount-text";
import {
	DESCRIPTION_MAX_LENGTH,
	lacksLetterOrDigit
} from "../../../../shared/utils/description-rules";
import { shownError } from "../../../../shared/utils/field-error";
import { shareBody, shareValueError } from "../../share-choice";
import { type ItemFormModel, type ItemSplit } from "./item-form.model";

const SPLIT_OPTIONS: readonly UiSegmentedOption<ItemSplit>[] = [
	{ value: "none", label: "Sin dividir" },
	{ value: "percent", label: "Porcentaje" },
	{ value: "fixed", label: "Monto fijo" }
];

let nextItemFormId = 0;

function splitType(split: ItemSplit): ShareType | null {
	return split === "none" ? null : split;
}

function modelFrom(
	item: TransactionItem | null,
	defaultDate: string
): ItemFormModel {
	if (!item) {
		return {
			description: "",
			amount: "",
			date: defaultDate,
			split: "none",
			splitValue: ""
		};
	}
	return {
		description: item.description,
		amount: formatAmountText(item.amount),
		date: item.date,
		split: item.shareType ?? "none",
		splitValue: item.shareValue === null ? "" : String(item.shareValue)
	};
}

@Component({
	selector: "app-item-form",
	imports: [
		FormField,
		UiButton,
		UiDatePicker,
		UiFieldError,
		UiFieldLabel,
		UiInput,
		UiSegmentedControl
	],
	templateUrl: "./item-form.html",
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ItemForm {
	readonly item = input<TransactionItem | null>(null);
	readonly defaultDate = input.required<string>();
	readonly busy = input(false);
	readonly saved = output<CreateTransactionItemBody>();
	readonly removed = output<void>();
	readonly cancelled = output<void>();

	protected readonly id = `item-form-${nextItemFormId++}`;
	protected readonly splitOptions = SPLIT_OPTIONS;
	protected readonly shownError = shownError;
	protected readonly confirmingRemove = signal(false);

	private readonly injector = inject(Injector);
	private readonly removeButton = viewChild("removeButton", {
		read: ElementRef<HTMLButtonElement>
	});
	private readonly confirmRemoveButton = viewChild("confirmRemoveButton", {
		read: ElementRef<HTMLButtonElement>
	});
	private readonly descriptionInput =
		viewChild.required<ElementRef<HTMLInputElement>>("descriptionInput");
	private readonly amountInput =
		viewChild.required<ElementRef<HTMLInputElement>>("amountInput");
	private readonly datePicker = viewChild.required(UiDatePicker);
	private readonly splitValueInput =
		viewChild<ElementRef<HTMLInputElement>>("splitValueInput");

	protected readonly model = linkedSignal<ItemFormModel>(() =>
		modelFrom(this.item(), this.defaultDate())
	);

	protected readonly itemForm = form(this.model, path => {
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
		required(path.amount, { message: "Escribe el monto." });
		validate(path.amount, ({ value }) =>
			value() && parseAmountText(value()) === null
				? {
						kind: "amount",
						message:
							"Escribe un monto entero en pesos, con signo menos si descuenta."
					}
				: null
		);
		required(path.date, { message: "Elige la fecha." });
		validate(path.splitValue, ({ value, valueOf }) => {
			const message = shareValueError(
				splitType(valueOf(path.split)),
				value()
			);
			return message ? { kind: "share", message } : null;
		});
	});

	protected readonly isEditing = computed(() => this.item() !== null);
	protected readonly splitLabel = computed(() =>
		this.model().split === "percent" ? "Mi porcentaje" : "Mi monto"
	);

	constructor() {
		afterNextRender({
			write: () => this.descriptionInput().nativeElement.focus()
		});
	}

	protected chooseSplit(split: ItemSplit) {
		this.itemForm.split().value.set(split);
	}

	protected onEnter(event: Event) {
		if (event.target instanceof HTMLInputElement) {
			event.preventDefault();
			this.save();
		}
	}

	protected save() {
		if (this.busy()) {
			return;
		}
		if (this.itemForm().invalid()) {
			this.itemForm().markAsTouched();
			this.focusFirstInvalid();
			return;
		}
		const value = this.model();
		const share = shareBody(splitType(value.split), value.splitValue);
		this.saved.emit({
			description: value.description.trim(),
			amount: parseAmountText(value.amount) ?? 0,
			date: value.date,
			shareType: share.shareType,
			shareValue: share.shareValue
		});
	}

	protected askRemove() {
		this.confirmingRemove.set(true);
		this.focusAfterRender(() => this.confirmRemoveButton());
	}

	protected keepItem() {
		this.confirmingRemove.set(false);
		this.focusAfterRender(() => this.removeButton());
	}

	private focusAfterRender(
		target: () => ElementRef<HTMLButtonElement> | undefined
	) {
		afterNextRender(
			{ write: () => target()?.nativeElement.focus() },
			{ injector: this.injector }
		);
	}

	protected remove() {
		if (this.busy()) {
			return;
		}
		this.removed.emit();
	}

	private focusFirstInvalid() {
		if (this.itemForm.description().invalid()) {
			this.descriptionInput().nativeElement.focus();
		} else if (this.itemForm.amount().invalid()) {
			this.amountInput().nativeElement.focus();
		} else if (this.itemForm.date().invalid()) {
			this.datePicker().focus();
		} else {
			this.splitValueInput()?.nativeElement.focus();
		}
	}
}
