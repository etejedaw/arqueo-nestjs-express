import {
	type ContactSummaryAdjustment,
	type CreateAdjustmentBody,
	type UpdateAdjustmentBody
} from "../../../../core/models";
import {
	formatAmountText,
	parseAmountText
} from "../../../../shared/utils/amount-text";
import { type AdjustmentFormModel } from "./adjustment-editor.model";

export function initialAdjustmentModel(
	adjustment: ContactSummaryAdjustment | null
): AdjustmentFormModel {
	if (!adjustment) {
		return { amount: "", direction: "add", description: "" };
	}
	return {
		amount: formatAmountText(Math.abs(adjustment.amount)),
		direction: adjustment.amount < 0 ? "subtract" : "add",
		description: adjustment.description
	};
}

export function adjustmentAmountError(text: string): string | null {
	if (!text) {
		return null;
	}
	const amount = parseAmountText(text);
	if (amount === null) {
		return "Escribe un monto entero en pesos, sin decimales.";
	}
	if (amount === 0) {
		return "El monto tiene que ser mayor que 0.";
	}
	return amount < 0
		? "Escribe el monto sin signo y elige abajo si suma o resta."
		: null;
}

export function signedAmount(model: AdjustmentFormModel): number | null {
	const amount = parseAmountText(model.amount);
	if (amount === null || amount <= 0) {
		return null;
	}
	return model.direction === "subtract" ? -amount : amount;
}

export function createBody(
	model: AdjustmentFormModel,
	contactId: string
): CreateAdjustmentBody {
	return {
		contactId,
		description: model.description.trim(),
		amount: signedAmount(model) ?? 0
	};
}

export function updateBody(
	model: AdjustmentFormModel,
	adjustment: ContactSummaryAdjustment
): UpdateAdjustmentBody {
	const body: UpdateAdjustmentBody = {};
	const description = model.description.trim();
	if (description !== adjustment.description) {
		body.description = description;
	}
	const amount = signedAmount(model);
	if (amount !== null && amount !== adjustment.amount) {
		body.amount = amount;
	}
	return body;
}
