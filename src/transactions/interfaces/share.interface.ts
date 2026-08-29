import type { ShareType } from "../types/share-type.type";

export interface Share {
	shareType: ShareType | null;
	shareValue: number | null;
}
