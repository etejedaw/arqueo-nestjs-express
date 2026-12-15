import { Contact } from "../../../src/contacts/entities/contact.entity";
import { sortByName } from "../../../src/contacts/helpers/sort-by-name.helper";

function contact(id: string, name: string, day = 1): Contact {
	return Object.assign(new Contact(), {
		id,
		name,
		createdAt: new Date(Date.UTC(2026, 0, day))
	});
}

describe("sortByName", () => {
	it("ignores case and accents and breaks ties by creation and id", () => {
		const contacts = [
			contact("5", "zoe"),
			contact("4", "ana", 2),
			contact("3", "Ana", 2),
			contact("2", "ÁNA", 1),
			contact("1", "Ñusta")
		];

		expect(sortByName(contacts).map(({ id }) => id)).toEqual([
			"2",
			"3",
			"4",
			"1",
			"5"
		]);
	});
});
