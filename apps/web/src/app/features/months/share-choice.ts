import { type ShareType } from "../../core/models";
import { parseCountText } from "../../shared/utils/amount-text";
import { type ShareBody } from "./share-choice.model";

const MAX_PERCENT = 100;

export function shareBody(
	type: ShareType | null,
	valueText: string
): ShareBody {
	if (type === null) {
		return { shareType: null, shareValue: null };
	}
	return { shareType: type, shareValue: parseCountText(valueText) };
}

export function shareValueError(
	type: ShareType | null,
	valueText: string
): string | null {
	if (type === null) {
		return null;
	}
	const value = parseCountText(valueText);
	if (value === null) {
		return type === "percent"
			? "Escribe un porcentaje entero, de 0 a 100."
			: "Escribe un monto entero en pesos.";
	}
	if (type === "percent" && value > MAX_PERCENT) {
		return "El porcentaje va de 0 a 100.";
	}
	return null;
}

export function leavesRest(type: ShareType, valueText: string): boolean {
	return type === "fixed" || parseCountText(valueText) !== MAX_PERCENT;
}
