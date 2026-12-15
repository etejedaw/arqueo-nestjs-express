import type { SummaryLine } from "../interfaces/summary-line.interface";

export type SummaryLineSource = Omit<SummaryLine, "amount" | "items">;
