export type SectionType = "income" | "expense";

export type ShareType = "percent" | "fixed";

export interface Section {
	id: string;
	code: string;
	name: string;
	description: string | null;
	type: SectionType;
	sortOrder: number;
	countsInTotal: boolean;
	recurringByDefault: boolean;
	shareType: ShareType;
	shareValue: number;
	defaultContactId: string | null;
}

export interface SectionCode {
	code: string;
	name: string;
}

export interface CreateSectionBody {
	name: string;
	type: SectionType;
	description?: string;
	sortOrder?: number;
	countsInTotal?: boolean;
	recurringByDefault?: boolean;
	shareType?: ShareType;
	shareValue?: number;
	defaultContactId?: string | null;
	code?: string;
	connect?: boolean;
}

export type UpdateSectionBody = Partial<
	Pick<
		Section,
		| "name"
		| "sortOrder"
		| "countsInTotal"
		| "recurringByDefault"
		| "shareType"
		| "shareValue"
		| "defaultContactId"
	> & { description: string | null }
>;
