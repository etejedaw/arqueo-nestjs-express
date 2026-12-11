import { environment } from "../../../environments/environment";
import { type MonthRef } from "../../core/models";

export function monthApiUrl({ year, month }: MonthRef): string {
	return `${environment.apiUrl}/periods/${year}/${month}`;
}
