// @ts-check
import { join } from "node:path";

import eslint from "@eslint/js";
import angular from "angular-eslint";
import eslintPluginPrettierRecommended from "eslint-plugin-prettier/recommended";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
	{
		ignores: [
			"**/dist",
			"**/coverage",
			"**/node_modules",
			"**/.angular",
			"**/out-tsc",
			".worktree",
			"tmp"
		]
	},
	{
		files: ["apps/api/**/*.ts"],
		extends: [
			eslint.configs.recommended,
			...tseslint.configs.strictTypeChecked,
			...tseslint.configs.stylisticTypeChecked,
			eslintPluginPrettierRecommended
		],
		languageOptions: {
			globals: {
				...globals.node,
				...globals.jest
			},
			sourceType: "commonjs",
			parserOptions: {
				projectService: true,
				tsconfigRootDir: join(import.meta.dirname, "apps/api")
			}
		},
		plugins: {
			"simple-import-sort": simpleImportSort
		},
		rules: {
			"@typescript-eslint/no-explicit-any": "off",
			"@typescript-eslint/no-extraneous-class": [
				"error",
				{ allowWithDecorator: true }
			],
			"@typescript-eslint/no-floating-promises": "error",
			"@typescript-eslint/no-unsafe-argument": "warn",
			"@typescript-eslint/prefer-nullish-coalescing": [
				"error",
				{ ignorePrimitives: { string: true } }
			],
			"@typescript-eslint/restrict-template-expressions": [
				"error",
				{
					allowAny: false,
					allowBoolean: false,
					allowNever: false,
					allowNullish: false,
					allowNumber: true,
					allowRegExp: false
				}
			],
			"@typescript-eslint/no-unused-vars": [
				"error",
				{ varsIgnorePattern: "^_", argsIgnorePattern: "^_" }
			],
			eqeqeq: ["error", "always"],
			"no-console": "error",
			"simple-import-sort/imports": "error",
			"simple-import-sort/exports": "error",
			"prettier/prettier": ["error", { endOfLine: "auto" }]
		}
	},
	{
		files: ["apps/web/**/*.ts"],
		extends: [
			eslint.configs.recommended,
			...tseslint.configs.strict,
			...tseslint.configs.stylistic,
			...angular.configs.tsRecommended
		],
		processor: angular.processInlineTemplates,
		plugins: {
			"simple-import-sort": simpleImportSort
		},
		rules: {
			"@typescript-eslint/no-non-null-assertion": "off",
			"@typescript-eslint/consistent-type-definitions": "off",
			"@typescript-eslint/no-unused-vars": [
				"error",
				{ varsIgnorePattern: "^_", argsIgnorePattern: "^_" }
			],
			"@typescript-eslint/consistent-type-imports": [
				"error",
				{ fixStyle: "inline-type-imports" }
			],
			"@typescript-eslint/no-extraneous-class": [
				"error",
				{ allowWithDecorator: true }
			],
			"@typescript-eslint/no-invalid-void-type": "off",
			"@angular-eslint/directive-selector": [
				"error",
				{ type: "attribute", prefix: ["app", "ui"], style: "camelCase" }
			],
			"@angular-eslint/component-selector": [
				"error",
				{ type: "element", prefix: ["app", "ui"], style: "kebab-case" }
			],
			"simple-import-sort/imports": "error",
			"simple-import-sort/exports": "error",
			curly: ["error", "all"],
			eqeqeq: ["error", "always", { null: "ignore" }],
			"no-console": ["error", { allow: ["warn", "error"] }]
		}
	},
	{
		files: [
			"apps/web/src/app/shared/ui/button/**/*.ts",
			"apps/web/src/app/shared/ui/icon-button/**/*.ts"
		],
		rules: {
			"@angular-eslint/component-selector": [
				"error",
				{ type: "attribute", prefix: ["app", "ui"], style: "camelCase" }
			]
		}
	},
	{
		files: ["apps/web/**/*.html"],
		extends: [
			...angular.configs.templateRecommended,
			...angular.configs.templateAccessibility
		]
	}
);
