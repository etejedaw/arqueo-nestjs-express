import type { Contact } from "../entities/contact.entity";

const nameCollator = new Intl.Collator("es", { sensitivity: "base" });

export function sortByName(contacts: Contact[]): Contact[] {
	return [...contacts].sort(
		(first, second) =>
			nameCollator.compare(first.name, second.name) ||
			first.createdAt.getTime() - second.createdAt.getTime() ||
			first.id.localeCompare(second.id)
	);
}
