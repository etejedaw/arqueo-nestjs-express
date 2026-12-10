export interface UiActionMenuItem {
	id: string;
	label: string;
	icon: string;
	tone?: "danger";
	hint?: string;
	disabled?: boolean;
	separated?: boolean;
}
