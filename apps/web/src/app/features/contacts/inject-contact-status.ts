import { HttpErrorResponse } from "@angular/common/http";
import { inject, signal } from "@angular/core";

import { type Contact } from "../../core/models";
import { ContactsService } from "../../core/services/contacts";
import { ToastService } from "../../core/services/toast";
import { reportHttpFailure } from "../../core/utils/http-failure";
import { type ContactStatusOptions } from "./inject-contact-status.model";

const NOT_FOUND_STATUS = 404;
const DEACTIVATE_FAILED_MESSAGE =
	"No se pudo desactivar el contacto. Inténtalo de nuevo.";
const REACTIVATE_FAILED_MESSAGE =
	"No se pudo reactivar el contacto. Inténtalo de nuevo.";

export function injectContactStatus(options: ContactStatusOptions) {
	const contacts = inject(ContactsService);
	const toast = inject(ToastService);
	const inFlight = signal<ReadonlySet<string>>(new Set());

	function settle(id: string) {
		inFlight.update(
			current => new Set([...current].filter(other => other !== id))
		);
	}

	function toggle(contact: Contact) {
		if (inFlight().has(contact.id)) {
			return;
		}
		const isActive = contact.deletedAt === null;
		const request = isActive
			? contacts.deactivate(contact.id)
			: contacts.reactivate(contact.id);
		inFlight.update(current => new Set(current).add(contact.id));
		request.subscribe({
			next: () => {
				settle(contact.id);
				toast.success(
					isActive
						? `Desactivaste a ${contact.name}. Sigue en los meses donde ya estaba.`
						: `Reactivaste a ${contact.name}. Ya puedes asignarle filas.`
				);
				options.settled();
			},
			error: (error: unknown) => {
				settle(contact.id);
				reportHttpFailure(
					toast,
					error,
					isActive
						? DEACTIVATE_FAILED_MESSAGE
						: REACTIVATE_FAILED_MESSAGE
				);
				if (
					error instanceof HttpErrorResponse &&
					error.status === NOT_FOUND_STATUS
				) {
					options.settled();
				}
			}
		});
	}

	return {
		toggle,
		isSaving: (contact: Contact) => inFlight().has(contact.id)
	};
}
