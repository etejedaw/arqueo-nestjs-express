export type ItemSplit = "none" | "percent" | "fixed";

export interface ItemFormModel {
	description: string;
	amount: string;
	date: string;
	split: ItemSplit;
	splitValue: string;
}
