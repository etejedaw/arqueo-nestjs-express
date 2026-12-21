import {
	type CreateSectionBody,
	type Section,
	type SectionCode,
	type UpdateSectionBody
} from "../../../../core/models";
import { parseCountText } from "../../../../shared/utils/amount-text";
import {
	type SectionEditorData,
	type SectionFormModel,
	type SectionLink
} from "./section-editor.model";

// accents and other combining marks left after NFD, like the tilde of "ñ"
const COMBINING_MARKS = /\p{M}/gu;
const NOT_LETTER_OR_DIGIT = /[^\p{L}\p{N}]+/gu;

function comparableName(name: string): string {
	return name
		.normalize("NFD")
		.replace(COMBINING_MARKS, "")
		.toLowerCase()
		.replace(NOT_LETTER_OR_DIGIT, " ")
		.trim();
}

export function initialSectionModel(data: SectionEditorData): SectionFormModel {
	const section = data.section;
	if (section) {
		return {
			name: section.name,
			type: section.type,
			shareType: section.shareType,
			shareValue: String(section.shareValue),
			countsInTotal: section.countsInTotal,
			recurringByDefault: section.recurringByDefault,
			description: section.description ?? "",
			sortOrder: String(section.sortOrder),
			defaultContactId: section.defaultContactId ?? ""
		};
	}
	const lastOrder = Math.max(
		-1,
		...data.sections.map(candidate => candidate.sortOrder)
	);
	return {
		name: "",
		type: data.type,
		shareType: "percent",
		shareValue: "100",
		countsInTotal: true,
		recurringByDefault: false,
		description: "",
		sortOrder: String(lastOrder + 1),
		defaultContactId: ""
	};
}

export function matchingCode(
	name: string,
	codes: readonly SectionCode[],
	sections: readonly Section[]
): SectionCode | null {
	const wanted = comparableName(name);
	if (!wanted) {
		return null;
	}
	const inThisMonth = new Set(sections.map(section => section.code));
	return (
		codes.find(
			code =>
				!inThisMonth.has(code.code) &&
				(comparableName(code.name) === wanted ||
					comparableName(code.code) === wanted)
		) ?? null
	);
}

export function createSectionBody(
	model: SectionFormModel,
	match: SectionCode | null,
	link: SectionLink
): CreateSectionBody {
	const body: CreateSectionBody = {
		name: model.name.trim(),
		type: model.type,
		shareType: model.shareType,
		shareValue: parseCountText(model.shareValue) ?? 0,
		countsInTotal: model.countsInTotal,
		recurringByDefault: model.recurringByDefault
	};
	const description = model.description.trim();
	if (description) {
		body.description = description;
	}
	const sortOrder = parseCountText(model.sortOrder);
	if (sortOrder !== null) {
		body.sortOrder = sortOrder;
	}
	if (model.type === "expense" && model.defaultContactId) {
		body.defaultContactId = model.defaultContactId;
	}
	if (match && link === "connect") {
		body.code = match.code;
	}
	if (match && link === "separate") {
		body.connect = false;
	}
	return body;
}

export function updateSectionBody(
	model: SectionFormModel,
	section: Section
): UpdateSectionBody {
	const body: UpdateSectionBody = {};
	const name = model.name.trim();
	if (name !== section.name) {
		body.name = name;
	}
	const shareValue = parseCountText(model.shareValue);
	if (
		model.shareType !== section.shareType ||
		(shareValue !== null && shareValue !== section.shareValue)
	) {
		body.shareType = model.shareType;
		body.shareValue = shareValue ?? section.shareValue;
	}
	if (model.countsInTotal !== section.countsInTotal) {
		body.countsInTotal = model.countsInTotal;
	}
	if (model.recurringByDefault !== section.recurringByDefault) {
		body.recurringByDefault = model.recurringByDefault;
	}
	const description = model.description.trim() || null;
	if (description !== (section.description || null)) {
		body.description = description;
	}
	const sortOrder = parseCountText(model.sortOrder);
	if (sortOrder !== null && sortOrder !== section.sortOrder) {
		body.sortOrder = sortOrder;
	}
	const defaultContactId = model.defaultContactId || null;
	if (defaultContactId !== section.defaultContactId) {
		body.defaultContactId = defaultContactId;
	}
	return body;
}
