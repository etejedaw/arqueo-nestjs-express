import { HttpErrorResponse } from "@angular/common/http";
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	type ElementRef,
	inject,
	signal,
	viewChild
} from "@angular/core";
import { form, FormField, required, validate } from "@angular/forms/signals";
import { injectDialogRef } from "ng-primitives/dialog";
import { type Observable } from "rxjs";

import { type Contact } from "../../../../../core/models";
import { ContactsService } from "../../../../../core/services/contacts";
import { ToastService } from "../../../../../core/services/toast";
import { reportHttpFailure } from "../../../../../core/utils/http-failure";
import {
	UiButton,
	UiDialog,
	UiFieldError,
	UiFieldLabel,
	UiInput
} from "../../../../../shared/ui";
import { lacksLetterOrDigit } from "../../../../../shared/utils/description-rules";
import { shownError } from "../../../../../shared/utils/field-error";
import {
	type ContactEditorData,
	type ContactEditorResult,
	type ContactFormModel
} from "./contact-editor.model";

const NAME_MAX_LENGTH = 80;
const NOT_FOUND_STATUS = 404;
const NAME_REQUIRED_MESSAGE = "Escribe el nombre del contacto.";
const SAVE_FAILED_MESSAGE =
	"No se pudo guardar el contacto. Inténtalo de nuevo.";

@Component({
	selector: "app-contact-editor",
	imports: [
		FormField,
		UiButton,
		UiDialog,
		UiFieldError,
		UiFieldLabel,
		UiInput
	],
	template: `
		<ui-dialog
			[heading]="contact ? 'Renombrar contacto' : 'Nuevo contacto'"
			size="sm"
			[dismissible]="!isSaving()"
			(closed)="dismiss()"
		>
			<form
				id="contact-editor-form"
				novalidate
				(submit)="onSubmit($event)"
			>
				<label uiFieldLabel for="contact-name">Nombre</label>
				<input
					#nameInput
					uiInput
					id="contact-name"
					autocomplete="off"
					placeholder="Ej: Prici"
					[formField]="contactForm.name"
					[attr.aria-invalid]="
						shownError(contactForm.name()) ? true : null
					"
					[attr.aria-describedby]="
						shownError(contactForm.name())
							? 'contact-name-error'
							: 'contact-name-hint'
					"
				/>
				@if (shownError(contactForm.name()); as message) {
					<ui-field-error id="contact-name-error">{{
						message
					}}</ui-field-error>
				} @else {
					<p
						id="contact-name-hint"
						class="m-0 mt-1.5 text-xs text-fg-muted"
					>
						{{
							contact
								? "Cambia en todos los meses donde aparece."
								: "Solo lo ves tú. No recibe avisos ni necesita una cuenta."
						}}
					</p>
				}
			</form>

			<ng-container dialogFooter>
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
					type="submit"
					form="contact-editor-form"
					[attr.aria-busy]="isSaving() || null"
				>
					{{
						isSaving()
							? "Guardando…"
							: contact
								? "Guardar cambios"
								: "Crear contacto"
					}}
				</button>
			</ng-container>
		</ui-dialog>
	`,
	host: { class: "contents" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ContactEditor {
	private readonly dialogRef = injectDialogRef<
		ContactEditorData,
		ContactEditorResult
	>();
	private readonly contacts = inject(ContactsService);
	private readonly toast = inject(ToastService);
	private readonly nameInput =
		viewChild.required<ElementRef<HTMLInputElement>>("nameInput");

	protected readonly shownError = shownError;
	protected readonly contact = this.dialogRef.data.contact;
	protected readonly isSaving = signal(false);
	protected readonly model = signal<ContactFormModel>({
		name: this.contact?.name ?? ""
	});

	protected readonly contactForm = form(this.model, path => {
		required(path.name, { message: NAME_REQUIRED_MESSAGE });
		validate(path.name, ({ value }) => {
			const name = value().trim();
			if (value() && !name) {
				return { kind: "name", message: NAME_REQUIRED_MESSAGE };
			}
			if (name.length > NAME_MAX_LENGTH) {
				return {
					kind: "length",
					message: "Usa como máximo 80 caracteres."
				};
			}
			return lacksLetterOrDigit(name)
				? {
						kind: "text",
						message: "Usa al menos una letra o un número."
					}
				: null;
		});
	});

	constructor() {
		afterNextRender({
			write: () => this.nameInput().nativeElement.focus()
		});
	}

	protected onSubmit(event: Event) {
		event.preventDefault();
		if (this.isSaving()) {
			return;
		}
		if (this.contactForm().invalid()) {
			this.contactForm().markAsTouched();
			this.nameInput().nativeElement.focus();
			return;
		}
		const name = this.model().name.trim();
		const contact = this.contact;
		if (!contact) {
			this.save(this.contacts.create({ name }));
			return;
		}
		if (name === contact.name) {
			this.close(false);
			return;
		}
		this.save(this.contacts.update(contact.id, { name }));
	}

	protected dismiss() {
		if (this.isSaving()) {
			return;
		}
		this.close(false);
	}

	private save(request: Observable<Contact>) {
		this.isSaving.set(true);
		request.subscribe({
			next: () => this.close(true),
			error: (error: unknown) => {
				this.isSaving.set(false);
				reportHttpFailure(this.toast, error, SAVE_FAILED_MESSAGE);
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
}
