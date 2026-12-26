# Endurecimiento ante entradas inesperadas

**Released:** 2026-08-23

## Summary

Ronda de pruebas con entradas impredecibles, URLs manipuladas, carreras y sesiones que cambian en medio de una operación, sobre `auth`, `users`, `admin`, `periods`, `months` y `sections`, junto con las correcciones de los fallos que cubren. La validación rechaza antes del DTO lo que no debe llegar a la base, y la creación y el borrado de secciones pasan a ejecutarse en transacciones con bloqueo.

## Highlights

- Bodies en forma de array, claves de prototipo y caracteres nulos se rechazan con `422`.
- Las carreras al crear o borrar secciones quedan serializadas por bloqueos de fila.
- Cobertura nueva del primer arranque de una instancia vacía, de una sesión completa por HTTP y de la coherencia entre migraciones y entidades.

## Fixed

- `RequestValidationPipe` rechaza un array donde se espera un objeto, las claves `__proto__`, `constructor` y `prototype`, y los strings con `\u0000` en body y query.
- `JwtAuthGuard` rechaza un header `Bearer` con algo después del token.
- Cambiar el perfil o la contraseña de un usuario desactivado durante la petición responde `401`.
- `SectionsService.create` bloquea el mes mientras crea la sección, con `PeriodsService.findOneForShare`.
- `SectionsService.remove` bloquea la sección antes de comprobar que no tenga filas y borrarla.

## Changed

- `SectionsService.create` recibe `year` y `month` en vez de `periodId` y resuelve el mes dentro de su transacción.
- La documentación de los endpoints de `admin` indica que `:id` acepta un UUID de cualquier versión.

## Files of interest

- `src/common/pipes/request-validation.pipe.ts`
- `src/auth/guards/jwt-auth.guard.ts`
- `src/users/users.controller.ts`
- `src/sections/sections.service.ts`
- `src/periods/periods.service.ts`
- `test/database/migrations.e2e-spec.ts`
- `test/admin/initial-admin.e2e-spec.ts`

## Commits

- `02f7615` — test(auth): cover unexpected input on login and the session guard
- `4e7a145` — test(auth): cover unexpected input on login sessions, refresh and logout
- `373079b` — test(users): cover unexpected input on the profile and password endpoints
- `491def3` — test(admin): cover unpredictable input on every admin users endpoint
- `76a560c` — test(periods): split the unexpected input cases and cover manipulated urls and changed sessions
- `1b6cff2` — test(months): split the unexpected input cases and cover races, wrong shapes and changed sessions
- `f2d18a9` — test(sections): split the unexpected input cases and cover races, accents and manipulated ids
- `bb5561c` — docs(api): state that the admin user id accepts a uuid of any version
- `986adc2` — fix(common): reject array bodies, prototype keys and nul characters before validating
- `f9c3bfa` — fix(auth): reject a bearer header with anything after the token
- `6367965` — fix(users): answer 401 when the session user is deactivated during a profile change
- `e77cdb7` — fix(sections): lock the month while creating a section and the section while deleting it
- `1e074b0` — test(e2e): expect the fixed behavior in the former failing tests
- `ebd9058` — test(admin): cover the first start of an empty instance with the logged admin password
- `e8e4df8` — test(database): check that the migrations leave the schema the entities describe
- `aa5b102` — test(auth): cover a whole session over http from login to logout and admin deactivation
- `29c0139` — test(errors): pin the code, spanish message and status of every domain error
- `b343900` — test(common): cover the payload too large message of the exceptions filter
