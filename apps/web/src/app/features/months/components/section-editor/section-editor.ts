import { HttpErrorResponse } from "@angular/common/http";
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	type ElementRef,
	inject,
	signal,
	viewChild
} from "@angular/core";
import { rxResource } from "@angular/core/rxjs-interop";
import { form, FormField, required, validate } from "@angular/forms/signals";
import { injectDialogRef } from "ng-primitives/dialog";
import { type Observable } from "rxjs";

import {
	type Section,
	type SectionType,
	type ShareType
} from "../../../../core/models";
import { ToastService } from "../../../../core/services/toast";
import { apiErrorCode } from "../../../../core/utils/api-error";
import { reportHttpFailure } from "../../../../core/utils/http-failure";
import {
	UiButton,
	UiDialog,
	UiFieldError,
	UiFieldLabel,
	UiInput,
	UiSegmentedControl,
	type UiSegmentedOption,
	UiSwitch,
	UiTextarea
} from "../../../../shared/ui";
import { parseCountText } from "../../../../shared/utils/amount-text";
import { shownError } from "../../../../shared/utils/field-error";
import { monthLabel } from "../../../../shared/utils/month-calendar";
import { injectContactChoices } from "../../inject-contact-choices";
import { SectionsService } from "../../sections";
import { leavesRest, shareValueError } from "../../share-choice";
import { ContactPicker } from "../contact-picker/contact-picker";
import {
	type SectionEditorData,
	type SectionEditorResult,
	type SectionFormModel,
	type SectionLink
} from "./section-editor.model";
import {
	createSectionBody,
	initialSectionModel,
	matchingCode,
	updateSectionBody
} from "./section-form";

const NOT_FOUND_STATUS = 404;
const CONTACT_NOT_FOUND_CODE = "CONTACT_NOT_FOUND";
const SAVE_FAILED_MESSAGE =
	"No se pudo guardar la sección. Inténtalo de nuevo.";

const TYPE_OPTIONS: readonly UiSegmentedOption<SectionType>[] = [
	{ value: "expense", label: "Egreso" },
	{ value: "income", label: "Ingreso" }
];

const SHARE_OPTIONS: readonly UiSegmentedOption<ShareType>[] = [
	{ value: "percent", label: "Porcentaje" },
	{ value: "fixed", label: "Monto fijo" }
];

@Component({
	selector: "app-section-editor",
	imports: [
		ContactPicker,
		FormField,
		UiButton,
		UiDialog,
		UiFieldError,
		UiFieldLabel,
		UiInput,
		UiSegmentedControl,
		UiSwitch,
		UiTextarea
	],
	templateUrl: "./section-editor.html",
	host: { class: "contents" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class SectionEditor {
	private readonly dialogRef = injectDialogRef<
		SectionEditorData,
		SectionEditorResult
	>();
	private readonly sections = inject(SectionsService);
	private readonly toast = inject(ToastService);
	private readonly data = this.dialogRef.data;

	private readonly nameInput =
		viewChild.required<ElementRef<HTMLInputElement>>("nameInput");
	private readonly shareValueInput =
		viewChild.required<ElementRef<HTMLInputElement>>("shareValueInput");
	private readonly sortOrderInput =
		viewChild.required<ElementRef<HTMLInputElement>>("sortOrderInput");

	protected readonly shownError = shownError;
	protected readonly typeOptions = TYPE_OPTIONS;
	protected readonly shareOptions = SHARE_OPTIONS;
	protected readonly editedSection: Section | null = this.data.section;
	protected readonly monthLabel = monthLabel(this.data.month);
	protected readonly contacts = injectContactChoices();
	protected readonly isSaving = signal(false);
	protected readonly link = signal<SectionLink>("connect");
	protected readonly model = signal<SectionFormModel>(
		initialSectionModel(this.data)
	);

	private readonly codes = rxResource({
		params: () => (this.editedSection ? undefined : true),
		stream: () => this.sections.codes()
	});

	protected readonly sectionForm = form(this.model, path => {
		required(path.name, { message: "Escribe el nombre de la sección." });
		validate(path.name, ({ value }) =>
			value() && !value().trim()
				? { kind: "name", message: "Escribe el nombre de la sección." }
				: null
		);
		validate(path.shareValue, ({ value, valueOf }) => {
			const message = shareValueError(valueOf(path.shareType), value());
			return message ? { kind: "share", message } : null;
		});
		validate(path.sortOrder, ({ value }) =>
			value().trim() && parseCountText(value()) === null
				? {
						kind: "order",
						message: "Escribe un número entero, desde 0."
					}
				: null
		);
	});

	protected readonly match = computed(() =>
		this.codes.hasValue()
			? matchingCode(
					this.model().name,
					this.codes.value(),
					this.data.sections
				)
			: null
	);

	protected readonly linkOptions = computed(
		(): readonly UiSegmentedOption<SectionLink>[] => [
			{
				value: "connect",
				label: `Conectar con ${this.match()?.name ?? ""}`
			},
			{ value: "separate", label: "Crear aparte" }
		]
	);

	protected readonly typeLabel = computed(() =>
		this.model().type === "income" ? "Ingreso" : "Egreso"
	);

	protected readonly offersDefaultContact = computed(() => {
		const { type, shareType, shareValue, defaultContactId } = this.model();
		return (
			type === "expense" &&
			(defaultContactId !== "" ||
				!!this.editedSection?.defaultContactId ||
				leavesRest(shareType, shareValue))
		);
	});

	constructor() {
		afterNextRender({
			write: () => this.nameInput().nativeElement.focus()
		});
	}

	protected chooseType(type: SectionType) {
		this.sectionForm.type().value.set(type);
	}

	protected chooseShareType(type: ShareType) {
		this.sectionForm.shareType().value.set(type);
	}

	protected chooseCountsInTotal(value: boolean) {
		this.sectionForm.countsInTotal().value.set(value);
	}

	protected chooseRecurringByDefault(value: boolean) {
		this.sectionForm.recurringByDefault().value.set(value);
	}

	protected chooseDefaultContact(contactId: string) {
		this.sectionForm.defaultContactId().value.set(contactId);
	}

	protected onSubmit(event: Event) {
		event.preventDefault();
		if (this.isSaving()) {
			return;
		}
		if (this.sectionForm().invalid()) {
			this.sectionForm().markAsTouched();
			this.focusFirstInvalid();
			return;
		}
		const section = this.editedSection;
		if (!section) {
			this.save(
				this.sections.create(
					this.data.month,
					createSectionBody(this.model(), this.match(), this.link())
				)
			);
			return;
		}
		const body = updateSectionBody(this.model(), section);
		if (Object.keys(body).length === 0) {
			this.close(false);
			return;
		}
		this.save(this.sections.update(this.data.month, section.id, body));
	}

	protected dismiss() {
		if (this.isSaving()) {
			return;
		}
		this.close(false);
	}

	private save(request: Observable<Section>) {
		this.isSaving.set(true);
		request.subscribe({
			next: () => this.close(true),
			error: (error: unknown) => {
				this.isSaving.set(false);
				reportHttpFailure(this.toast, error, SAVE_FAILED_MESSAGE);
				if (apiErrorCode(error) === CONTACT_NOT_FOUND_CODE) {
					this.contacts.reload();
					return;
				}
				if (
					error instanceof HttpErrorResponse &&
					error.status === NOT_FOUND_STATUS
				) {
					this.close(true);
				}
			}
		});
	}

	private close(changed: boolean) {
		this.dialogRef.close({ changed });
	}

	private focusFirstInvalid() {
		if (this.sectionForm.name().invalid()) {
			this.nameInput().nativeElement.focus();
		} else if (this.sectionForm.shareValue().invalid()) {
			this.shareValueInput().nativeElement.focus();
		} else {
			this.sortOrderInput().nativeElement.focus();
		}
	}
}
