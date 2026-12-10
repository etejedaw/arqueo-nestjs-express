import { Directive } from "@angular/core";
import { NgpTextarea } from "ng-primitives/textarea";

@Directive({
	selector: "textarea[uiTextarea]",
	hostDirectives: [{ directive: NgpTextarea, inputs: ["id", "disabled"] }],
	host: { class: "ui-input" }
})
export class UiTextarea {}
