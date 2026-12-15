export interface SummarySection {
	id: string;
	name: string;
	type: "income" | "expense";
	defaultContactId: string | null;
}
