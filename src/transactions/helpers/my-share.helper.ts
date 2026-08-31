import type { Transaction } from "../entities/transaction.entity";
import type { TransactionItem } from "../entities/transaction-item.entity";
import type { Share } from "../interfaces/share.interface";
import type { TransactionItemWithShare } from "../interfaces/transaction-item-with-share.interface";
import type { TransactionSection } from "../interfaces/transaction-section.interface";
import type { TransactionWithShare } from "../interfaces/transaction-with-share.interface";
import type { ShareType } from "../types/share-type.type";

const MAX_PERCENT = 100;
const PERCENT_BASE = 100n;
const HALF_PERCENT_BASE = PERCENT_BASE / 2n;

export function isValidShare({ shareType, shareValue }: Share): boolean {
	if (shareType === null || shareValue === null)
		return shareType === null && shareValue === null;

	return shareType === "fixed" || shareValue <= MAX_PERCENT;
}

export function calculateShare(
	amount: number,
	shareType: ShareType,
	shareValue: number
): number {
	return shareType === "percent"
		? percentShare(amount, shareValue)
		: fixedShare(amount, shareValue);
}

export function calculateItemShare({
	amount,
	shareType,
	shareValue
}: Pick<TransactionItem, "amount" | "shareType" | "shareValue">): number {
	if (shareType === null || shareValue === null) return amount;

	return calculateShare(amount, shareType, shareValue);
}

export function totalItemShare(
	items: Pick<TransactionItem, "amount" | "shareType" | "shareValue">[]
): bigint {
	return items.reduce(
		(total, item) => total + BigInt(calculateItemShare(item)),
		0n
	);
}

export function withMyShare(
	transaction: Transaction,
	section: TransactionSection
): TransactionWithShare {
	const { items, ...fields } = transaction;
	const itemsWithShare = items.map(item => withItemShare(item));

	return {
		...fields,
		items: itemsWithShare,
		myShare:
			itemsWithShare.length > 0
				? Number(totalItemShare(items))
				: transactionShare(transaction, section)
	};
}

function withItemShare(item: TransactionItem): TransactionItemWithShare {
	return Object.assign({ myShare: calculateItemShare(item) }, item);
}

function transactionShare(
	{ amount, shareType, shareValue }: Transaction,
	section: TransactionSection
): number {
	if (shareType === null || shareValue === null)
		return calculateShare(amount, section.shareType, section.shareValue);

	return calculateShare(amount, shareType, shareValue);
}

function percentShare(amount: number, percent: number): number {
	const product = BigInt(amount) * BigInt(percent);
	const magnitude = product < 0n ? -product : product;
	const rounded = (magnitude + HALF_PERCENT_BASE) / PERCENT_BASE;

	return Number(product < 0n ? -rounded : rounded);
}

function fixedShare(amount: number, shareValue: number): number {
	const share = Math.min(shareValue, Math.abs(amount));

	return amount < 0 ? 0 - share : share;
}
