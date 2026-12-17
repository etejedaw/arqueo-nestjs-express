export interface FieldErrorSource {
	touched(): boolean;
	errors(): readonly { message?: string }[];
}
