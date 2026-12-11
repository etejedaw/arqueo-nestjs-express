export interface MonthRef {
	year: number;
	month: number;
}

export interface Period extends MonthRef {
	id: string;
}
