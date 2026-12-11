// "$ -1.250.000" or "-1250000": optional minus, digits with optional thousand dots
const AMOUNT_TEXT = /^-?\d{1,3}(\.\d{3})+$|^-?\d+$/;

export function parseAmountText(text: string): number | null {
	const compact = text.replace(/[\s$]/g, "");
	if (!AMOUNT_TEXT.test(compact)) {
		return null;
	}
	const value = Number(compact.replace(/\./g, ""));
	return Number.isSafeInteger(value) ? value : null;
}

export function parseCountText(text: string): number | null {
	const compact = text.trim();
	if (!/^\d+$/.test(compact)) {
		return null;
	}
	const value = Number(compact);
	return Number.isSafeInteger(value) ? value : null;
}
