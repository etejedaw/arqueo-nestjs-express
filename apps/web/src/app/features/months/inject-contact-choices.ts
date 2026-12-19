import { computed, inject } from "@angular/core";
import { rxResource } from "@angular/core/rxjs-interop";

import { ContactsService } from "../../core/services/contacts";

export function injectContactChoices() {
	const contacts = inject(ContactsService);
	const resource = rxResource({ stream: () => contacts.list("all") });
	const all = computed(() => (resource.hasValue() ? resource.value() : null));

	return {
		all,
		hasFailed: computed(() => resource.status() === "error"),
		nameOf: (id: string | null) =>
			all()?.find(contact => contact.id === id)?.name ?? null,
		reload: () => resource.reload()
	};
}

export type ContactChoices = ReturnType<typeof injectContactChoices>;
