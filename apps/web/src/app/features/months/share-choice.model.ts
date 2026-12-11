import { type ShareType } from "../../core/models";

export interface ShareBody {
	shareType: ShareType | null;
	shareValue: number | null;
}
