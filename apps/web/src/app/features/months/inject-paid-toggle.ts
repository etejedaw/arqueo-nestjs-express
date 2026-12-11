import { HttpErrorResponse } from "@angular/common/http";
import { effect, inject, signal, untracked } from "@angular/core";

import { type Transaction } from "../../core/models";
import { ToastService } from "../../core/services/toast";
import { reportHttpFailure } from "../../core/utils/http-failure";
import { type PaidToggleOptions } from "./inject-paid-toggle.model";
import { TransactionsService } from "./transactions";

const PAID_FAILED_MESSAGE = "No se pudo marcar la fila. Inténtalo de nuevo.";
const NOT_FOUND_STATUS = 404;

export function injectPaidToggle(options: PaidToggleOptions) {
	const transactions = inject(TransactionsService);
	const toast = inject(ToastService);
	const inFlight = signal<ReadonlySet<string>>(new Set());
	const requested = signal<ReadonlyMap<string, boolean>>(new Map());

	effect(() => {
		options.rows();
		untracked(() => {
			const pending = inFlight();
			requested.update(
				current =>
					new Map([...current].filter(([id]) => pending.has(id)))
			);
		});
	});

	function settle(id: string) {
		inFlight.update(current => {
			const next = new Set(current);
			next.delete(id);
			return next;
		});
	}

	function forget(id: string) {
		requested.update(current => {
			const next = new Map(current);
			next.delete(id);
			return next;
		});
	}

	function toggle(row: Transaction, paid: boolean) {
		if (inFlight().has(row.id)) {
			return;
		}
		inFlight.update(current => new Set(current).add(row.id));
		requested.update(current => new Map(current).set(row.id, paid));
		transactions.update(options.month(), row.id, { paid }).subscribe({
			next: () => {
				settle(row.id);
				options.saved();
			},
			error: (error: unknown) => {
				settle(row.id);
				forget(row.id);
				reportHttpFailure(toast, error, PAID_FAILED_MESSAGE);
				if (
					error instanceof HttpErrorResponse &&
					error.status === NOT_FOUND_STATUS
				) {
					options.saved();
				}
			}
		});
	}

	function isPaid(row: Transaction): boolean {
		return requested().get(row.id) ?? row.paid;
	}

	function isSaving(row: Transaction): boolean {
		return inFlight().has(row.id);
	}

	return { toggle, isPaid, isSaving };
}

export type PaidToggle = ReturnType<typeof injectPaidToggle>;
