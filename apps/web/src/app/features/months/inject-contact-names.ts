import { computed, inject, linkedSignal, type Signal } from "@angular/core";
import { rxResource } from "@angular/core/rxjs-interop";

import { type Contact } from "../../core/models";
import { ContactsService } from "../../core/services/contacts";
import { type ContactNames, type MonthData } from "./month-view.model";

function assignedContacts({ sections, rows }: MonthData): string {
	const ids = [
		...sections.map(section => section.defaultContactId),
		...rows.flatMap(row => [
			row.contactId,
			row.splitContactId,
			row.debtor?.contactId
		])
	];
	return [...new Set(ids.filter(Boolean))].sort().join();
}

export function injectContactNames(
	data: Signal<MonthData | undefined>
): Signal<ContactNames> {
	const contacts = inject(ContactsService);
	const resource = rxResource({
		params: () => {
			const loaded = data();
			return (loaded && assignedContacts(loaded)) || undefined;
		},
		stream: () => contacts.list("all")
	});
	const loaded = computed(() =>
		resource.hasValue() ? resource.value() : undefined
	);

	return linkedSignal<Contact[] | undefined, ContactNames>({
		source: loaded,
		computation: (list, previous) =>
			list
				? new Map(list.map(contact => [contact.id, contact.name]))
				: (previous?.value ?? new Map())
	}).asReadonly();
}
