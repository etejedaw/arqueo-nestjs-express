import { HttpErrorResponse } from "@angular/common/http";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	type ElementRef,
	inject,
	signal,
	viewChild
} from "@angular/core";
import { email, form, FormField, required } from "@angular/forms/signals";
import { ActivatedRoute, Router } from "@angular/router";

import { type LoginCredentials } from "../../../core/models";
import { AuthService } from "../../../core/services/auth";
import { errorMessage } from "../../../core/utils/error-messages";
import {
	UiAlert,
	UiButton,
	UiEyebrow,
	UiFieldError,
	UiFieldLabel,
	UiIconButton,
	UiInput
} from "../../../shared/ui";
import { safeReturnUrl } from "./safe-return-url";

const LOGIN_FAILED_MESSAGE =
	"No pudimos iniciar sesión. Inténtalo de nuevo en un momento.";

function sameCredentials(a: LoginCredentials, b: LoginCredentials): boolean {
	return a.email === b.email && a.password === b.password;
}

@Component({
	selector: "app-login",
	imports: [
		FormField,
		UiAlert,
		UiButton,
		UiEyebrow,
		UiFieldError,
		UiFieldLabel,
		UiIconButton,
		UiInput
	],
	templateUrl: "./login.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class Login {
	private readonly auth = inject(AuthService);
	private readonly router = inject(Router);
	private readonly route = inject(ActivatedRoute);

	private readonly emailInput =
		viewChild.required<ElementRef<HTMLInputElement>>("emailInput");
	private readonly passwordInput =
		viewChild.required<ElementRef<HTMLInputElement>>("passwordInput");

	protected readonly isSubmitting = signal(false);
	protected readonly showPassword = signal(false);

	protected readonly credentials = signal<LoginCredentials>({
		email: "",
		password: ""
	});

	protected readonly loginForm = form(this.credentials, path => {
		required(path.email, { message: "Ingresa tu email." });
		email(path.email, { message: "Ingresa un email válido." });
		required(path.password, { message: "Ingresa tu contraseña." });
	});

	private readonly submittedCredentials = signal<LoginCredentials | null>(
		null
	);
	private readonly serverError = signal("");

	protected readonly visibleServerError = computed(() => {
		const submitted = this.submittedCredentials();
		if (!submitted || !sameCredentials(submitted, this.credentials())) {
			return "";
		}
		return this.serverError();
	});

	protected readonly emailError = computed(() => {
		const field = this.loginForm.email();
		return field.touched() ? (field.errors()[0]?.message ?? "") : "";
	});

	protected readonly passwordError = computed(() => {
		const field = this.loginForm.password();
		return field.touched() ? (field.errors()[0]?.message ?? "") : "";
	});

	protected togglePasswordVisibility() {
		this.showPassword.update(visible => !visible);
	}

	protected onSubmit(event: Event) {
		event.preventDefault();
		if (this.isSubmitting()) {
			return;
		}
		if (this.loginForm().invalid()) {
			this.loginForm().markAsTouched();
			this.focusFirstInvalidField();
			return;
		}

		const submitted = { ...this.credentials() };
		this.isSubmitting.set(true);
		this.serverError.set("");
		this.submittedCredentials.set(submitted);

		this.auth.login(submitted).subscribe({
			next: () => this.enterApp(),
			error: (error: unknown) => {
				this.isSubmitting.set(false);
				this.serverError.set(errorMessage(error, LOGIN_FAILED_MESSAGE));
				if (
					error instanceof HttpErrorResponse &&
					error.status === 401
				) {
					this.passwordInput().nativeElement.select();
				}
			}
		});
	}

	private enterApp() {
		const target = safeReturnUrl(
			this.route.snapshot.queryParamMap.get("returnUrl")
		);
		this.auth.loadUser().subscribe({
			next: () => this.router.navigateByUrl(target),
			error: () => this.router.navigateByUrl(target)
		});
	}

	private focusFirstInvalidField() {
		const target = this.loginForm.email().invalid()
			? this.emailInput()
			: this.passwordInput();
		target.nativeElement.focus();
	}
}
