import { ArgumentMetadata, UnprocessableEntityException } from "@nestjs/common";
import {
	IsInt,
	IsNotEmpty,
	IsOptional,
	IsString,
	MaxLength
} from "class-validator";

import { RequestValidationPipe } from "../../../src/common/pipes/request-validation.pipe";

class OptionalNoteDto {
	@IsString()
	@IsOptional()
	readonly title?: string;
}

class NoteDto {
	@MaxLength(5)
	@IsString()
	@IsNotEmpty()
	readonly title: string;

	@IsInt() readonly pages: number;
}

const pipe = new RequestValidationPipe();

function numberArgument(type: ArgumentMetadata["type"]): ArgumentMetadata {
	return { type, metatype: Number, data: "month" };
}

const bodyArgument: ArgumentMetadata = { type: "body", metatype: NoteDto };

async function validationErrorOf(
	body: unknown,
	argument: ArgumentMetadata = bodyArgument
): Promise<unknown> {
	const error: unknown = await pipe
		.transform(body, argument)
		.catch((failure: unknown) => failure);
	expect(error).toBeInstanceOf(UnprocessableEntityException);

	return (error as UnprocessableEntityException).getResponse();
}

describe("RequestValidationPipe", () => {
	it.each(["9", "0x9", "9e0", "1e1", "2.026e3"])(
		"leaves the route param %s as written for the explicit pipe to parse",
		async value => {
			await expect(
				pipe.transform(value, numberArgument("param"))
			).resolves.toBe(value);
		}
	);

	it("still converts a numeric query value", async () => {
		await expect(
			pipe.transform("9", numberArgument("query"))
		).resolves.toBe(9);
	});

	it("converts a valid body to the DTO", async () => {
		await expect(
			pipe.transform({ title: "Hola", pages: 3 }, bodyArgument)
		).resolves.toBeInstanceOf(NoteDto);
	});

	it("answers 422 with a single message per field", async () => {
		await expect(validationErrorOf({ pages: "3" })).resolves.toEqual({
			code: "VALIDATION_FAILED",
			message: "Revisa los datos ingresados",
			details: [
				{ field: "title", messages: ["Es obligatorio"] },
				{ field: "pages", messages: ["Debe ser un número entero"] }
			]
		});
	});

	it("rejects a field the DTO does not declare", async () => {
		await expect(
			validationErrorOf({ title: "Hola", pages: 3, isAdmin: true })
		).resolves.toMatchObject({
			details: [
				{ field: "isAdmin", messages: ["Este campo no está permitido"] }
			]
		});
	});

	it("reports the required fields of a body that is an empty array", async () => {
		await expect(validationErrorOf([])).resolves.toMatchObject({
			details: [
				{ field: "title", messages: ["Es obligatorio"] },
				{ field: "pages", messages: ["Debe ser un número entero"] }
			]
		});
	});

	it("rejects an array body even when every field of the DTO is optional", async () => {
		await expect(
			validationErrorOf([], { type: "body", metatype: OptionalNoteDto })
		).resolves.toEqual({
			code: "VALIDATION_FAILED",
			message: "Revisa los datos ingresados",
			details: []
		});
	});

	it.each(["__proto__", "constructor", "prototype"])(
		"rejects the %s key like any field the DTO does not declare",
		async key => {
			const body: unknown = JSON.parse(
				`{"title":"Hola","pages":3,"${key}":{"isAdmin":true}}`
			);

			await expect(validationErrorOf(body)).resolves.toMatchObject({
				details: [
					{ field: key, messages: ["Este campo no está permitido"] }
				]
			});
		}
	);

	it("rejects a text with a NUL character, which the database cannot store", async () => {
		await expect(
			validationErrorOf({ title: "Ho\u0000la", pages: 3 })
		).resolves.toMatchObject({
			details: [
				{
					field: "title",
					messages: ["Tiene un carácter que no se puede guardar"]
				}
			]
		});
	});

	it("rejects a NUL character in a query value", async () => {
		await expect(
			validationErrorOf(
				{ search: "a\u0000" },
				{ type: "query", metatype: Object }
			)
		).resolves.toMatchObject({ details: [{ field: "search" }] });
	});
});
