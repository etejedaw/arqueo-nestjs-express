export class SeriesDebtorChangedError extends Error {
	constructor(readonly seriesId: string) {
		super("The debtor series changed while the series was being locked");
		this.name = new.target.name;
	}
}
