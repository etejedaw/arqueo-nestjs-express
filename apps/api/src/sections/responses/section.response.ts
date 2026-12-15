import { Expose } from "class-transformer";

import type { SectionType } from "../types/section-type.type";
import type { ShareType } from "../types/share-type.type";

export class SectionResponse {
	@Expose() readonly id: string;
	@Expose() readonly code: string;
	@Expose() readonly name: string;
	@Expose() readonly description: string | null;
	@Expose() readonly type: SectionType;
	@Expose() readonly sortOrder: number;
	@Expose() readonly countsInTotal: boolean;
	@Expose() readonly recurringByDefault: boolean;
	@Expose() readonly shareType: ShareType;
	@Expose() readonly shareValue: number;
	@Expose() readonly defaultContactId: string | null;
}
