export type ToastVariant = "info" | "success" | "warning" | "error";

export interface Toast {
	message: string;
	variant: ToastVariant;
	onDismiss?: () => void;
}
