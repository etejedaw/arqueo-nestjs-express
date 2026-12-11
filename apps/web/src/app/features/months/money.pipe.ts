import { Pipe, type PipeTransform } from "@angular/core";

import { type SectionType } from "../../core/models";
import { formatMoney, formatSignedMoney } from "./money";

@Pipe({ name: "money" })
export class MoneyPipe implements PipeTransform {
	transform(value: number): string {
		return formatMoney(value);
	}
}

@Pipe({ name: "signedMoney" })
export class SignedMoneyPipe implements PipeTransform {
	transform(value: number, type: SectionType): string {
		return formatSignedMoney(value, type);
	}
}
