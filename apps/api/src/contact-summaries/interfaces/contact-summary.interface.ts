import type { SummaryAdjustment } from "./summary-adjustment.interface";
import type { SummaryContact } from "./summary-contact.interface";
import type { SummaryGroup } from "./summary-group.interface";
import type { SummaryLine } from "./summary-line.interface";

export interface ContactSummary {
	contact: SummaryContact;
	shared: SummaryGroup<SummaryLine>;
	owed: SummaryGroup<SummaryLine>;
	adjustments: SummaryGroup<SummaryAdjustment>;
	total: number;
}
