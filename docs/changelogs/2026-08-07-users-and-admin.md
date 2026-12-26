# Gestión de usuarios y administración

**Released:** 2026-08-07

## Summary

No hay registro público: las cuentas las crea un administrador desde `admin/users`, con una contraseña generada por el servidor. `UsersModule` quedó como dueño de la entidad y de sus reglas, y `AdminModule` como la capa HTTP sobre él. El service lanza errores de dominio y un filtro por módulo, construido con `createErrorsFilter`, los traduce a HTTP. La respuesta se recorta con `@Serialize` y clases `*.response.ts`, no en la entidad.

## Highlights

- Alta, listado, consulta, edición, desactivación, reactivación, borrado y reset de contraseña en `/api/v1/admin/users`.
- Siempre queda al menos un administrador activo, garantizado con locks dentro de una transacción.
- Baja reversible con soft delete (`deletedAt`), separada del borrado definitivo.
- El hash de la contraseña no sale en ninguna respuesta.

## Added

- Entidad `User` con `isAdmin` y `deletedAt`, y `UsersService` con CRUD, `reactivate` y `updatePassword`.
- `AdminModule` con `AdminController`, `AdminService` y `GeneratePasswordService` (8 caracteres hexadecimales).
- Errores `UserNotFoundError` (404), `EmailAlreadyInUseError` (409) y `LastAdminError` (409).
- `createErrorsFilter`, decorador `@Serialize` y `ClassSerializerInterceptor` global con `excludeExtraneousValues`.
- Respuestas `UserResponse` y `CreatedUserResponse`.
- Colección Bruno de los endpoints de administración en `docs/api/admin/`.

## Changed

- El controlador REST inicial de `users` se quitó; el módulo quedó solo con el service.
- Los DTO de `users` son tipos planos; la validación vive en los DTO de `admin`.
- El flag `isActive` se reemplazó por la columna de borrado `deletedAt`.
- El email se puede editar, y `isAdmin` es obligatorio en el alta.
- `deactivate` y `delete` responden 204 sin cuerpo.

## Removed

- `parseConstraintViolation` (`src/database/postgres-errors.ts`): el email duplicado se comprueba antes de guardar, incluyendo usuarios desactivados.
- Paquetes `passport`, `passport-jwt` y `@nestjs/passport`.

## Fixed

- Validación de UUID en los parámetros de ruta.
- Editar un usuario con el email de otro responde 409 en vez de fallar contra el constraint.

## Files of interest

- `src/users/users.service.ts`
- `src/users/users.errors.ts`
- `src/users/entities/user.entity.ts`
- `src/admin/admin.controller.ts`
- `src/admin/admin.service.ts`
- `src/common/filters/create-errors-filter.ts`
- `src/common/decorators/serialize.decorator.ts`
- `docs/api/admin/`

## Commits

- `d0ce06a` — feat(users): add users module with user entity and dtos
- `c6ee7b6` — fix(users): validate uuid route params
- `9adf46f` — feat(users): inject repository and implement find one
- `901e1bf` — refactor(users): remove rest controller and keep module service only
- `1a945cf` — refactor(users): replace validated dtos with plain types
- `08419eb` — feat(users): add is admin column to user entity
- `f2d434f` — feat(users): implement crud methods with soft delete and reactivate
- `5162a66` — refactor(users): replace is active flag with delete date column
- `9422685` — feat(users): guard last admin and throw domain errors in users service
- `d1e35c2` — refactor(users): check email availability before creating user
- `0a365bd` — feat(users): include soft deleted users in find all
- `0de10a8` — feat(admin): add user creation with server generated password
- `c7316ea` — feat(users): add update password method and keep it out of update dto
- `a6ad3eb` — refactor(users): parameterize the active filter and report whether the change applied
- `00f6fef` — feat(users): allow updating the email
- `da5885d` — refactor(admin): require is admin when creating a user
- `5f2edda` — feat(admin): add user management endpoints
- `16657a4` — test(admin): add admin and generate password service specs
- `b575bad` — docs(api): document the remaining admin user endpoints
- `41b192e` — docs(api): take the scheme from the base url variable
- `da58070` — feat(common): add errors filter factory to map domain errors to http
- `92f5656` — test(common): add errors filter factory spec
- `3ac54fd` — feat(users): map domain errors to http status codes
- `8e95636` — feat(users): reject an email already used by another user on update
- `e70ead3` — docs(api): document the real status codes of each error
- `e647b0a` — feat(common): add serialize decorator to pick the response dto
- `88ea837` — test(common): add serialize decorator spec
- `9d98c4c` — feat(app): register the class serializer interceptor
- `820abcc` — feat(admin): serialize the user responses
- `20acf82` — refactor(admin): move the created user interface to its own file
- `22093a0` — chore(deps): remove passport packages
- `318b511` — docs(api): document the serialized responses
- `4be4157` — feat(admin): answer 204 without body when deleting a user
- `5082ce5` — docs(api): pin a fixed user id in the admin requests
- `f671eb6` — docs(api): document the 204 responses of deactivate and delete
