# Mensajes de error en inglés

**Released:** 2026-09-04

## Summary

Los mensajes de error y de validación de la API pasan de español a inglés, el mismo idioma del código, los commits y los `code`. Los `code`, los status y la forma de la respuesta no cambian.

## Highlights

- Errores HTTP, de validación e internos en inglés.
- Errores de dominio de `auth`, `users`, `periods`, `sections`, `transactions` y `months` en inglés.

## Changed

- Textos de `AllExceptionsFilter`, `validation-messages.ts`, `validationExceptionFactory` y los `*.errors.ts` de cada módulo.
- `docs/architecture.md` registra la convención y su razón, y los ejemplos de `docs/api/` muestran los mensajes nuevos.

## Migration

- Un cliente que compare el texto de `message` debe usar `code`.
- Los mensajes de errores nuevos se escriben en inglés.

## Files of interest

- `src/common/filters/all-exceptions.filter.ts`
- `src/common/validation/validation-messages.ts`
- `src/common/validation/validation-exception.factory.ts`
- `docs/architecture.md`

## Commits

- `72f3a17` — fix(common): send the http, validation and internal error messages in english
- `f12381c` — fix(auth): send the auth and session error messages in english
- `0ed28bc` — fix(users): send the users error messages in english
- `24cfd08` — fix(periods): send the periods error messages in english
- `7a6afca` — fix(sections): send the sections error messages in english
- `eeb6a7d` — fix(transactions): send the transactions error messages in english
- `a08d9ce` — fix(months): send the month summary error message in english
- `a86fca0` — docs(architecture): state that error and validation messages are sent in english
- `0f0aa79` — docs(api): show the error and validation messages in english
- `b603e27` — docs(architecture): explain why error messages are sent in english
