export function sortOrderAfter(last: number | null, limit: number): number {
	return last === null ? 0 : Math.min(last + 1, limit);
}
