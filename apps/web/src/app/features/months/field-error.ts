import { type FieldErrorSource } from "./field-error.model";

export function shownError(field: FieldErrorSource): string {
	if (!field.touched()) {
		return "";
	}
	return field.errors()[0]?.message ?? "";
}
