import { type ContactNames } from "./month-view.model";

export function restLabel(names: ContactNames, contactId: string): string {
	const name = names.get(contactId);
	return name ? `Resto a ${name}` : "Resto asignado";
}
