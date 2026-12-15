import { ArgumentsHost } from "@nestjs/common";

import {
	ContactNotFoundError,
	ContactsErrorsFilter
} from "../../src/contacts/contacts.errors";

describe("contacts errors", () => {
	it("answers CONTACT_NOT_FOUND with status 404", () => {
		const json = jest.fn();
		const status = jest.fn(() => ({ json }));
		const host = {
			switchToHttp: () => ({ getResponse: () => ({ status }) })
		} as unknown as ArgumentsHost;

		new ContactsErrorsFilter().catch(
			new ContactNotFoundError("0f1e2d3c-4b5a-4968-8776-655443322110"),
			host
		);

		expect(status).toHaveBeenCalledWith(404);
		expect(json).toHaveBeenCalledWith({
			statusCode: 404,
			code: "CONTACT_NOT_FOUND",
			message: "The contact does not exist"
		});
	});
});
