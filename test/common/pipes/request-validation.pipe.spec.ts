import { ArgumentMetadata, UnprocessableEntityException } from "@nestjs/common";
import { IsInt, IsNotEmpty, IsString, MaxLength } from "class-validator";

import { RequestValidationPipe } from "../../../src/common/pipes/request-validation.pipe";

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

async function validationErrorOf(body: object): Promise<unknown> {
	const error: unknown = await pipe
		.transform(body, bodyArgument)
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
});
