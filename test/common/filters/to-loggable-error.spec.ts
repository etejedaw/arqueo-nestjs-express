import { QueryFailedError } from "typeorm";

import { toLoggableError } from "../../../src/common/filters/to-loggable-error";

const EMAIL = "ana.perez@arqueo.test";

describe("toLoggableError", () => {
	it("keeps the name, message and stack of an Error", () => {
		const error = new RangeError("fuera de rango");

		expect(toLoggableError(error)).toEqual({
			name: "RangeError",
			message: "fuera de rango",
			stack: error.stack
		});
	});

	it("keeps only name, message and stack of a QueryFailedError", () => {
		const driverError = Object.assign(
			new Error("duplicate key value violates unique constraint"),
			{ detail: `Key (email)=(${EMAIL}) already exists.` }
		);
		const error = new QueryFailedError(
			"INSERT INTO users(name, email) VALUES ($1, $2)",
			["Ana", EMAIL],
			driverError
		);

		const loggable = toLoggableError(error);

		expect(Object.keys(loggable).sort()).toEqual([
			"message",
			"name",
			"stack"
		]);
		expect(loggable.name).toBe("QueryFailedError");
		expect(JSON.stringify(loggable)).not.toContain(EMAIL);
		expect(JSON.stringify(loggable)).not.toContain("INSERT INTO");
	});

	it("does not follow the cause of an Error", () => {
		const error = new Error("falló", {
			cause: new Error(`Key (email)=(${EMAIL}) already exists.`)
		});

		expect(JSON.stringify(toLoggableError(error))).not.toContain(EMAIL);
	});

	it.each([
		["a string", `email ${EMAIL}`],
		["an object", { email: EMAIL }],
		["null", null],
		["undefined", undefined],
		["a number", 42]
	])("describes %s without its content", (_label, thrown) => {
		const loggable = toLoggableError(thrown);

		expect(Object.keys(loggable).sort()).toEqual(["message", "name"]);
		expect(JSON.stringify(loggable)).not.toContain(EMAIL);
	});
});
