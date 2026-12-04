import { Directive } from "@angular/core";
import { NgpInput } from "ng-primitives/input";

@Directive({
	selector: "input[uiInput]",
	hostDirectives: [{ directive: NgpInput, inputs: ["id", "disabled"] }],
	host: { class: "ui-input" }
})
export class UiInput {}
