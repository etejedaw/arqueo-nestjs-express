import { type Contact } from "../../../../../core/models";

export interface ContactEditorData {
	contact: Contact | null;
}

export interface ContactEditorResult {
	changed: boolean;
}

export interface ContactFormModel {
	name: string;
}
