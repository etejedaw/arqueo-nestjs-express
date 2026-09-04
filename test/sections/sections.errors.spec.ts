import { ArgumentsHost, ExceptionFilter } from "@nestjs/common";
import { FILTER_CATCH_EXCEPTIONS } from "@nestjs/common/constants";

import { DomainError } from "../../src/common/errors/domain.error";
import {
	InvalidShareError,
	SectionCodeAlreadyInUseError,
	SectionNotEmptyError,
	SectionNotFoundError,
	SectionsErrorsFilter
} from "../../src/sections/sections.errors";

const SECTION_ID = "0f1e2d3c-4b5a-4968-8776-655443322110";
const SECTION_CODE = "arriendo";

describe("sections errors", () => {
	it.each([
		{
			error: new SectionNotFoundError(SECTION_ID),
			statusCode: 404,
			code: "SECTION_NOT_FOUND",
			message: "The section does not exist"
		},
		{
			error: new SectionCodeAlreadyInUseError(SECTION_CODE),
			statusCode: 409,
			code: "SECTION_CODE_ALREADY_IN_USE",
			message: "A section with that code already exists in this month"
		},
		{
			error: new SectionNotEmptyError(SECTION_ID),
			statusCode: 409,
			code: "SECTION_NOT_EMPTY",
			message: "The section has transactions and cannot be deleted"
		},
		{
			error: new InvalidShareError("percent", 150),
			statusCode: 422,
			code: "INVALID_SHARE",
			message: "The share is not valid for that share type"
		}
	])(
		"answers $code with status $statusCode and its Spanish message",
		({ error, statusCode, code, message }) => {
			const { status, json } = catchWith(
				new SectionsErrorsFilter(),
				error
			);

			expect(error.code).toBe(code);
			expect(error.message).toBe(message);
			expect(status).toHaveBeenCalledWith(statusCode);
			expect(json).toHaveBeenCalledWith({ statusCode, code, message });
		}
	);

	it("catches exactly the errors of the sections module", () => {
		expect(
			Reflect.getMetadata(FILTER_CATCH_EXCEPTIONS, SectionsErrorsFilter)
		).toEqual([
			SectionNotFoundError,
			SectionCodeAlreadyInUseError,
			SectionNotEmptyError,
			InvalidShareError
		]);
	});
});

function catchWith(filter: ExceptionFilter, error: DomainError) {
	const json = jest.fn();
	const status = jest.fn().mockReturnValue({ json });
	const host = {
		switchToHttp: () => ({ getResponse: () => ({ status }) })
	} as unknown as ArgumentsHost;

	filter.catch(error, host);

	return { status, json };
}
