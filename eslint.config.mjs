// @ts-check
import { join } from "node:path";

import eslint from "@eslint/js";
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
	}
);
