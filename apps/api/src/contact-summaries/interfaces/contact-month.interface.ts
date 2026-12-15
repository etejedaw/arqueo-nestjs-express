import type { SummaryAdjustment } from "./summary-adjustment.interface";
import type { SummaryRow } from "./summary-row.interface";
import type { SummarySection } from "./summary-section.interface";

export interface ContactMonth {
	sections: SummarySection[];
	rows: SummaryRow[];
	adjustments: SummaryAdjustment[];
}
