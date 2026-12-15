import type { FieldError } from "../validation/field-error.interface";

export abstract class DomainError extends Error {
	abstract readonly code: string;
	readonly details?: FieldError[];

	constructor(message: string) {
		super(message);
		this.name = new.target.name;
	}
}
