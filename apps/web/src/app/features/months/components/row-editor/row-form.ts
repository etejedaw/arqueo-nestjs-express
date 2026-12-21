import {
	type CreateTransactionBody,
	type Section,
	type Transaction,
	type TransactionDebtorBody,
	type UpdateTransactionBody
} from "../../../../core/models";
import {
	formatAmountText,
	parseAmountText,
	parseCountText
} from "../../../../shared/utils/amount-text";
import { shareBody } from "../../share-choice";
import {
	type RowEditorData,
	type RowFormModel,
	type RowShareMode
} from "./row-editor.model";

function shareTypeOf(mode: RowShareMode) {
	return mode === "section" ? null : mode;
}

function defaultSection(data: RowEditorData): Section | undefined {
	return (
		data.sections.find(section => section.id === data.sectionId) ??
		data.sections.find(section => section.type === "expense") ??
		data.sections[0]
	);
}

function onlyIncomeSectionId({ sections }: RowEditorData): string {
	const income = sections.filter(section => section.type === "income");
	return income.length === 1 ? income[0].id : "";
}

function debtorBody(model: RowFormModel): TransactionDebtorBody | null {
	if (!model.hasDebtor) {
		return null;
	}
	return {
		contactId: model.debtorContactId,
		amount: parseAmountText(model.debtorAmount) ?? 0,
		sectionId: model.debtorSectionId
	};
}

export function changesDebtor(
	model: RowFormModel,
	row: Transaction | null
): boolean {
	const next = debtorBody(model);
	const current = row?.debtor ?? null;
	if (!next || !current) {
		return next !== current;
	}
	return (
		next.contactId !== current.contactId ||
		next.amount !== current.amount ||
		next.sectionId !== (current.sectionId ?? "")
	);
}

export function initialRowModel(data: RowEditorData): RowFormModel {
	const row = data.row;
	if (row) {
		return {
			amount: formatAmountText(row.amount),
			description: row.description,
			sectionId: row.sectionId,
			shareMode: row.shareType ?? "section",
			shareValue: row.shareValue === null ? "" : String(row.shareValue),
			repeat: "once",
			installmentNumber: "",
			installmentTotal: "",
			stopRepeating: false,
			notes: row.notes ?? "",
			contactId: row.contactId ?? "",
			splitContactId: row.splitContactId ?? "",
			hasDebtor: row.debtor !== null,
			debtorContactId: row.debtor?.contactId ?? "",
			debtorAmount: row.debtor ? formatAmountText(row.debtor.amount) : "",
			debtorSectionId: row.debtor
				? (row.debtor.sectionId ?? "")
				: onlyIncomeSectionId(data)
		};
	}
	const section = defaultSection(data);
	return {
		amount: "",
		description: "",
		sectionId: section?.id ?? "",
		shareMode: "section",
		shareValue: "",
		repeat: section?.recurringByDefault ? "monthly" : "once",
		installmentNumber: "1",
		installmentTotal: "",
		stopRepeating: false,
		notes: "",
		contactId: "",
		splitContactId: "",
		hasDebtor: false,
		debtorContactId: "",
		debtorAmount: "",
		debtorSectionId: onlyIncomeSectionId(data)
	};
}

export function createBody(model: RowFormModel): CreateTransactionBody {
	const share = shareBody(shareTypeOf(model.shareMode), model.shareValue);
	const notes = model.notes.trim();
	const body: CreateTransactionBody = {
		sectionId: model.sectionId,
		description: model.description.trim(),
		amount: parseAmountText(model.amount) ?? 0
	};
	if (share.shareType !== null) {
		body.shareType = share.shareType;
		body.shareValue = share.shareValue;
	}
	if (notes) {
		body.notes = notes;
	}
	if (model.contactId) {
		body.contactId = model.contactId;
	}
	if (model.splitContactId) {
		body.splitContactId = model.splitContactId;
	}
	const debtor = debtorBody(model);
	if (debtor) {
		body.debtor = debtor;
	}
	if (model.repeat === "installments") {
		body.installment = {
			number: parseCountText(model.installmentNumber) ?? 1,
			total: parseCountText(model.installmentTotal) ?? 1
		};
	} else {
		body.recurring = model.repeat === "monthly";
	}
	return body;
}

export function updateBody(
	model: RowFormModel,
	row: Transaction
): UpdateTransactionBody {
	const body: UpdateTransactionBody = {};
	const description = model.description.trim();
	if (description !== row.description) {
		body.description = description;
	}
	const amount = parseAmountText(model.amount);
	if (row.items.length === 0 && amount !== null && amount !== row.amount) {
		body.amount = amount;
	}
	if (model.sectionId !== row.sectionId) {
		body.sectionId = model.sectionId;
	}
	const share = shareBody(shareTypeOf(model.shareMode), model.shareValue);
	if (
		share.shareType !== row.shareType ||
		share.shareValue !== row.shareValue
	) {
		body.shareType = share.shareType;
		body.shareValue = share.shareValue;
	}
	const notes = model.notes.trim() || null;
	if (notes !== row.notes) {
		body.notes = notes;
	}
	const contactId = model.contactId || null;
	if (contactId !== row.contactId) {
		body.contactId = contactId;
	}
	const splitContactId = model.splitContactId || null;
	if (splitContactId !== row.splitContactId) {
		body.splitContactId = splitContactId;
	}
	if (changesDebtor(model, row)) {
		body.debtor = debtorBody(model);
	}
	if (model.stopRepeating) {
		body.recurring = false;
	}
	return body;
}
