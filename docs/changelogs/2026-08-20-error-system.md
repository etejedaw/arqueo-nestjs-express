# Sistema de errores

**Released:** 2026-08-20

## Summary

Toda respuesta de error de la API pasa a tener una sola forma, `{ statusCode, code, message, details? }`, con un `code` estable para que el cliente decida qué hacer y un `message` en español listo para mostrar. Los errores de dominio extienden `DomainError` y no conocen status HTTP: cada módulo los traduce con `createErrorsFilter`, y `AllExceptionsFilter` cubre el resto. El pipe, el interceptor y los filtros globales se registran como providers en `AppModule` y las rutas pierden el prefijo `api`.

## Highlights

- Códigos estables como `USER_NOT_FOUND`, `EMAIL_ALREADY_IN_USE` o `VALIDATION_FAILED`.
- Errores de validación con `details: [{ field, messages }]` y un solo mensaje por campo.
- Un body que no es JSON se rechaza con `415`.
- Las excepciones inesperadas salen como `INTERNAL_ERROR` y quedan en el log, sin filtrar detalles al cliente.

## Added

- `DomainError` y las interfaces `ErrorBody` y `ErrorResponse` en `common/errors/`.
- `AllExceptionsFilter`, con `code` y mensaje por status para las `HttpException` de Nest y los errores de cliente de Express.
- `RequestValidationPipe` y `validationExceptionFactory`, con los mensajes en `validation-messages.ts`.
- `JsonContentTypeMiddleware`, aplicado a todas las rutas.

## Changed

- `createErrorsFilter` recibe pares `[ErrorClass, HttpStatus]` en lugar de excepciones de Nest, y los errores de `auth`, `periods`, `sections` y `users` extienden `DomainError`.
- El pipe, `ClassSerializerInterceptor` y el filtro global pasan de `configureApp` a `APP_PIPE`, `APP_INTERCEPTOR` y `APP_FILTER`.
- Las rutas quedan bajo `/v1`, sin el prefijo `api`.

## Removed

- `ExplicitParamsValidationPipe`, reemplazado por `RequestValidationPipe`.

## Fixed

- Los DTO de `admin`, `months`, `sections` y `users` validan primero la regla básica de cada campo, para que un campo ausente no responda con un error de formato o de largo.

## Migration

- Los clientes deben cambiar `/api/v1/...` por `/v1/...`.
- El cuerpo de error cambia de forma: conviene decidir por `code` y no por el texto de `message`.
- Todo request con body debe enviar `Content-Type: application/json`.

## Files of interest

- `src/common/errors/domain.error.ts`
- `src/common/filters/all-exceptions.filter.ts`
- `src/common/filters/create-errors-filter.ts`
- `src/common/pipes/request-validation.pipe.ts`
- `src/common/validation/validation-exception.factory.ts`
- `src/common/middleware/json-content-type.middleware.ts`
- `src/app.module.ts`

## Commits

- `6061bf0` — feat(common): add the domain error base class and error response interfaces
- `f2fa57c` — feat(common): add a global filter that answers every error with a code and a spanish message
- `47a7ca2` — refactor(common): map domain errors to http statuses with stable codes
- `a2f6d61` — feat(common): answer validation errors with spanish messages per field
- `7f3366d` — feat(common): add the request validation pipe with one message per field
- `9a19f91` — feat(common): reject request bodies that are not json
- `1328269` — refactor(app): register global pipe, interceptor and filter as providers and drop the api prefix
- `449317f` — fix(admin): validate the basic constraint of each field first
- `ee376c6` — fix(months): validate the basic constraint of each field first
- `050b36a` — fix(sections): validate the basic constraint of each field first
- `21db734` — fix(users): validate the basic constraint of each field first
- `d46024d` — test(e2e): assert the error response format in the http helpers
- `a5e2477` — test(common): cover the global and domain error filters
- `064f10c` — test(common): cover the json content type middleware
- `4f5ca88` — test(common): cover the request validation pipe and its exception factory
- `01e8d9a` — test(e2e): move routes to /v1 and expect error codes in every module
- `4367461` — docs(api): document error codes and the unsupported media type response
- `6eb6d96` — docs(api): point the base url to /v1
- `04eebd5` — docs(readme): document routes under /v1
