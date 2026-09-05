# Architecture

Cómo está diseñado el backend: patrones, convenciones y el porqué de cada decisión. Trae reglas generales con un ejemplo, no inventarios que crecen con el proyecto. No nombra el stack ni repite lo que se lee en el código o en `package.json` (librerías, opciones, valores por defecto), y no trae reglas del negocio, que están en [`business-rules.md`](business-rules.md). Los endpoints están documentados en `docs/api/`.

## Módulos por dominio

El código se organiza por módulo de dominio, no por capa técnica:

```
src/
├── <módulo>/            # un módulo por dominio
│   └── <submódulo>/     # parte del dominio que este módulo usa y nadie más
├── common/              # piezas transversales: config, decoradores, errores, filtros, pipes y módulos de apoyo que usan varios módulos
└── database/            # data source del CLI, naming strategy y migraciones
```

Cada módulo de negocio nuevo sigue la misma forma.

Reglas:

- **Un módulo de negocio se puede copiar a otro repositorio, o sobrevivir a un cambio de base de datos, sin romperse.** No importa `src/database/` ni archivos internos de otro módulo: depende del framework, de `src/common/` y, si necesita otro módulo, lo declara en los `imports` de su `@Module` y usa solo lo que ese módulo exporta (`admin` importa `UsersModule`). La excepción son `@Auth`, `@CurrentUser` y el tipo `AuthUser`: solo marcan o leen el request, así que cualquier módulo los usa sin que cuente como depender de `auth`. Por eso `JwtModule` es global: el guard funciona en cualquier módulo sin importar `AuthModule`.
- **Las dependencias entre módulos van en un solo sentido.** `sections` importa de `periods`, nunca al revés; `users` es la base y no depende de ningún módulo. Los DTOs de un módulo viven en el módulo dueño del recurso.
- **Lo que opera sobre varios módulos a la vez vive en un módulo que los importa a todos.** `months` importa `periods` y `sections`: crear un mes con la copia de sus secciones, en una sola transacción, no cabe en `periods` sin crear un ciclo con `sections`. Los demás módulos tienen su CRUD simple.
- **Un módulo que necesita reaccionar a cambios de otro del que depende no invierte la dependencia.** No hay eventos ni `forwardRef`: un evento dejaría la reacción fuera de la transacción del cambio. Lo que depende de un servicio externo y necesita reintentos (un correo, un webhook) va a una tarea aparte.
- **Un módulo exporta solo lo que otro módulo inyecta.**
- **Un servicio externo se envuelve en dos niveles: un módulo que se nombra por lo que hace y, dentro, un submódulo por cada proveedor que lo implementa, con su nombre.** `mail/` es lo que usan los demás módulos y `mail/resend/` el que habla con Resend; si se suma otro proveedor, entra junto al primero, y la carpeta dice cuál implementa cada cosa. Los demás módulos solo importan el módulo que hace, así que cambiar o sumar un proveedor no los toca. Un paquete que no es un servicio externo se envuelve en un módulo que se nombra por lo que hace, sin el segundo nivel (`common/hashing/`), y lo nativo de Node y los paquetes del framework se usan directo.
- **Dónde vive un módulo lo decide el sentido de su dependencia, no de qué trata.** Una parte del dominio que el padre necesita llamar, y que nadie más usa, es un submódulo y vive dentro del padre (`src/<módulo>/<submódulo>/`); el padre lo importa y no lo re-exporta, así que fuera del padre nadie lo ve. Una parte que depende del padre, pero que el padre no necesita, es un módulo propio en `src/` aunque solo tenga sentido junto al padre. Así un módulo del que dependen muchos no crece con cada feature que lo usa. Si otro módulo necesita un submódulo, pasa a `src/<submódulo>/` como módulo propio.
- **La dependencia va del padre al submódulo.** El submódulo no importa el módulo ni los services del padre; sí puede usar sus entidades, tipos y decoradores.
- **Un endpoint anidado bajo el recurso de otro módulo vive en el módulo dueño de los datos.** `GET /periods/:year/:month/sections` está en `sections`, no en `periods`: así la ruta no obliga a invertir la dependencia entre módulos.
- **Nada se instancia a mano si puede ser un provider.** El pipe de validación, el interceptor de serialización y los filtros globales se registran como `APP_PIPE`, `APP_INTERCEPTOR` y `APP_FILTER` en los módulos, no en `main.ts`. `configureApp()` (`src/app.setup.ts`, que comparten `main.ts` y los e2e) solo configura lo que es de la instancia HTTP: helmet, cookies, CORS y versionado; `main.ts` suma el logger y `listen`.
- **Sin módulos de Nest para funciones puras.** Un `@Module` con su service tiene sentido cuando hay algo que inyectar (dependencias, estado, configuración). Un decorador, un DTO base o una función pura se importan directamente.

## Capas dentro de un módulo

```
controller   → adapta HTTP: lee params, query y body ya validados, llama al service y arma la respuesta
service      → reglas de negocio; no conoce HTTP ni el formato de la respuesta
entities/    → TypeORM; sin lógica de negocio
dto/         → entrada, validada con class-validator
decorators/  → decoradores propios del módulo; los que sirven a varios módulos van en common/decorators/
responses/   → salida, con @Expose() en cada campo que se publica
interfaces/  → tipos compuestos con nombre
types/       → alias de tipo, uno por archivo .type.ts
*.errors.ts  → errores de dominio del módulo y su mapeo a status HTTP
helpers/     → funciones puras con reglas de negocio del módulo, sin Nest ni base de datos; se testean en test/
utils/       → funciones puras sin reglas de negocio que solo usa el módulo; las que sirven a varios módulos van en common/
```

- **Controllers delgados.** Un handler llama a services y, como mucho, arma el sobre de la respuesta. Puede inyectar el service de un módulo que el suyo importa para resolver el recurso padre (el período del usuario) y pasarle su id al service propio; la regla de negocio queda en los services.
- **El service puede recibir el DTO de entrada** (`create(userId, periodId, createSectionDto)`). Lo que no hace es saber de HTTP: no lanza `HttpException` ni decide el formato de la respuesta.

## API HTTP

- **Versionado por URI:** todas las rutas cuelgan de `/v1`, sin prefijo global. Una versión nueva de un endpoint convive con la anterior bajo `/v2`.
- **`/auth` es para conseguir o recuperar credenciales y `/users/me` para operar sobre la cuenta propia con sesión.** Sin token no hay "me", así que lo que se hace sin sesión, como recuperar la contraseña, va en `/auth`.
- **Sin Swagger.** La API se documenta con la colección de Bruno en `docs/api/`.

## Integraciones externas

- **El submódulo de un servicio externo devuelve los tipos del módulo padre** (APIs HTTP, SDKs de terceros): el formato del servicio externo no sale del submódulo.
- **Sin interfaz común antes de tiempo.** Con un solo proveedor, el service del padre llama directo al del submódulo. Si dos proveedores llegan a implementar lo mismo, la interfaz común se decide entonces.
- **Si el servicio externo falla, el submódulo lanza un error propio** y el service del padre decide qué hacer.

## Errores

Toda respuesta de error tiene la forma `{ statusCode, code, message, details? }`, con `code` estable para que el frontend decida qué hacer y `message` en inglés listo para mostrar. El mensaje va en inglés porque el código, los commits y los `code` también lo están: la API habla un solo idioma.

- **El service lanza una subclase de `DomainError`** (`src/common/errors/domain.error.ts`) con su `code` y su mensaje. No sabe de status HTTP.
- **Cada módulo mapea sus errores en `<módulo>.errors.ts`** con `createErrorsFilter([[ErrorClass, HttpStatus]])` y lo registra como `APP_FILTER` en su módulo. La coincidencia es por `instanceof`, así que una subclase hereda el status de su padre.
- **`AllExceptionsFilter`** cubre el resto: las `HttpException` de Nest salen con un `code` y un mensaje en inglés por status, y cualquier otra excepción sale como error interno y queda en el log.
- **Content-Type:** cualquier request con body y un `Content-Type` distinto de `application/json`, con o sin `charset`, se rechaza. Un request sin body, como `PATCH /admin/users/:id/deactivate`, no se toca.
- **Errores de validación:** `422`, con `details: [{ field, messages }]` y mensajes en inglés (`src/common/validation/`). Cada campo trae un solo mensaje: el pipe corta en el primer error de cada campo (`stopAtFirstError`). Siguen en `400` los errores anteriores al DTO: un JSON mal formado y un parámetro de ruta inválido.
- **Los decoradores de validación de un campo se evalúan de abajo hacia arriba**, así que el chequeo más básico va al final, justo sobre `@IsOptional()`: `@MaxLength()`, `@IsString()`, `@IsNotEmpty()`. Un campo que falta responde `Is required` y no `Must be text` ni el largo máximo. Un decorador compuesto con `applyDecorators` evalúa los suyos en el orden en que los recibe.
- **Unicidad sin interpretar errores de Postgres:** el service consulta antes de escribir si el valor está libre, y el insert usa `orIgnore()` (`ON CONFLICT DO NOTHING`); si no inserta, lanza el error de dominio. Así una carrera entre dos requests responde el `409` del dominio y no un `500`, sin que el service lea códigos ni nombres de constraints, que lo atarían a la base. La constraint queda como red de seguridad.

## Validación y serialización

- **Entrada:** el pipe de validación global valida body, query y params contra el DTO del handler y los convierte a sus tipos. Un campo que el DTO no declara responde `422`. Los parámetros de ruta solo los convierten los pipes explícitos del handler (`ParseIntPipe`, `ParseUUIDPipe`), así `0x9` o `9e0` responden `400` en vez de convertirse en un número.
- **Salida:** `ClassSerializerInterceptor` serializa con `excludeExtraneousValues: true`. Solo sale lo que la clase de respuesta marca con `@Expose()`. La entidad y el service devuelven la fila completa, sin `@Exclude()` ni `select: false`: qué se publica se decide en la capa de transporte.
- **Cada handler que devuelve una entidad declara su respuesta con `@Serialize(ItemResponse)`.** Si un handler olvida el decorador, la entidad sale vacía (`{}`) en vez de filtrar campos como `password`: el olvido rompe la respuesta de forma visible, no la fuga. Un objeto plano (`{ deactivated }`) sale intacto.
- **Una clase de respuesta se nombra por lo que contiene, no por el endpoint:** `GET /:id` y `PATCH /:id` comparten `UserResponse`. Cada módulo tiene las suyas aunque se repitan con las de otro, para no depender de sus internos.

## Autenticación y permisos

- **Un endpoint protegido lleva `@Auth()` en su método, y lo que no lo lleva es público.** No hay guard global ni `@Public()`, y `@Auth` no se pone en la clase ni se mezcla con uno en la clase.
- **El login usa `JwtService` y un guard propio, sin Passport.** Un `LocalStrategy` leería el body en un guard, que corre antes que los pipes, y se saltaría la validación y la normalización del email.
- **El usuario se carga desde la base en cada request.** Un usuario desactivado o borrado queda fuera en su siguiente request aunque su token no haya vencido, y un cambio de rol rige de inmediato. Todo rechazo del guard de sesión responde `401`.
- **La sesión es un access token corto y un refresh token largo.** El access token viaja en el header `Authorization`. El refresh token viaja solo en la cookie `refresh_token` (`HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/v1/auth`), así el JavaScript del frontend nunca lo lee y el navegador solo lo manda a los endpoints de auth. El frontend llama con credenciales (`credentials: "include"`), y la API y el frontend comparten sitio para que `SameSite=Strict` deje pasar la cookie.
- **El refresh token se guarda hasheado** en `refresh_tokens`, una fila por sesión, con un hash rápido y no con uno lento como el de las contraseñas: es un valor aleatorio largo, así que el hash rápido no se puede revertir por fuerza bruta y permite buscarlo directo.
- **Cada refresh rota el token.** El usado queda marcado con `rotated_at` y se entrega uno nuevo con el vencimiento completo, así una sesión en uso no vence y una abandonada sí. La rotación y el token nuevo van en una transacción, para que dos refresh simultáneos con el mismo token no abran dos sesiones.
- **Reusar un refresh token ya rotado cierra todas las sesiones del usuario**, porque solo pasa si alguien más tiene una copia. La excepción es una ventana de gracia corta desde la rotación: un token ya usado que vuelve a llegar dentro de ella se toma como otra pestaña del mismo navegador que mandó el token viejo antes de recibir la cookie nueva, no como un robo. Responde `409` sin cerrar las sesiones ni borrar la cookie, y esa pestaña reintenta con la cookie que ya tiene. Pasada la ventana, el reuso cierra todas las sesiones. Un token cerrado con logout se borra en vez de marcarse, así reenviarlo se rechaza como un token que no existe, sin cerrar las otras sesiones.
- **Un token rotado se guarda hasta que vence, no se borra al rotar.** La detección de reuso lo necesita: solo si la fila sigue ahí, marcada como rotada, se distingue un reuso (alguien tiene una copia) de un token que nunca existió. Borrarlo al rotar haría que el reuso se rechace como un token que no existe, sin cerrar las sesiones del usuario.
- **El refresh valida al usuario igual que el guard.** Un usuario desactivado no refresca. Desactivar no borra los refresh tokens, así que si se reactiva a alguien antes de que venzan, sus sesiones vuelven. Borrar al usuario borra sus refresh tokens en cascada.

### Roles y permisos

Los roles y los permisos de cada uno se definen en `src/auth/auth.permissions.ts`, y el rol sale de `isAdmin`.

- **Cada endpoint declara el permiso que pide** con `@Auth("recurso:acción")`; `@Auth()` sin permisos exige solo sesión. Si el rol no tiene todos los permisos pedidos, responde `403`.
- **Un rol con `recurso:manage` tiene todas las acciones de ese recurso**, como en CASL, para que pasar a CASL sea cambiar solo el guard.

## Base de datos

- **El esquema cambia solo con migraciones.** `synchronize` está apagado.
- **Las migraciones corren al arrancar la API**, porque la imagen tiene que quedar funcionando al montarla, sin pasos manuales. Cada migración se registra en el arreglo de `src/database/migrations/index.ts`: la API y el CLI cargan solo las que están ahí.
- **Las migraciones no pasan por Nest.** El CLI de TypeORM usa `src/database/data-source.ts`, que arma su propio `DataSource` con la config de base de datos.
- **Una migración generada se revisa a mano antes de commitearla:** un renombre de columna sale como `DROP` + `ADD` y pierde los datos.
- **PK UUID** generadas por la base.
- **Fechas `timestamptz` siempre.** Toda entidad tiene `CreateDateColumn` y `UpdateDateColumn`, más `DeleteDateColumn` si usa softdelete, todas con `type: "timestamptz"`; sin él, Postgres guarda la hora sin zona y se corre.
- **Montos enteros en `bigint`**, nunca decimales ni `float`. El driver los lee como `number` (`parseInt8`), porque ningún monto se acerca a `Number.MAX_SAFE_INTEGER`.
- **Softdelete donde un recurso se desactiva.** Desactivar llena `deleted_at` y las consultas de TypeORM lo excluyen solas; `withDeleted` es explícito en el código (`scope=all`). El borrado físico es un endpoint aparte. Un recurso sin softdelete es una decisión explícita, no un olvido.
- **Los datos de un usuario cuelgan de una sola raíz con dueño.** En los datos financieros solo `periods` lleva `user_id`: secciones, filas e ítems llegan al usuario por su padre, el dueño se valida en el período y borrar la raíz borra en cascada todo lo que cuelga de ella.
- **Lo ajeno responde como lo que no existe.** Un recurso de otro usuario pedido por id responde el mismo `404` que uno inexistente: un `403` confirmaría que el id existe.
- **Relaciones con `Relation<>`.** Toda propiedad de relación dentro de un módulo se tipa como `Relation<Entidad>` (`transaction: Relation<Transaction>`). La metadata de los decoradores usaría la clase relacionada mientras el archivo se carga, y dos entidades que se importan entre sí harían fallar el arranque.
- **Una relación hacia la entidad de otro módulo se declara con su nombre como texto** (`@ManyToOne("Section")`) y la propiedad se tipa `unknown`, sin importar la clase. TypeORM conoce la FK y `migration:generate` la genera. Una columna plana con la FK escrita a mano en la migración no sirve: TypeORM propone borrar en cada `migration:generate` las FK que no ve en las entidades.
- **Nombres en snake_case** por `SnakeNamingStrategy` (`src/database/snake-naming.strategy.ts`): las propiedades en camelCase se convierten solas y las entidades no declaran `name` en sus columnas.
- **Nombres de constraints e índices predecibles:**

| Tipo                                           | Nombre                   |
| ---------------------------------------------- | ------------------------ |
| Clave primaria                                 | `pk_<tabla>`             |
| Unique (`@Unique`, `unique: true`, `OneToOne`) | `uq_<tabla>_<columnas>`  |
| Clave foránea                                  | `fk_<tabla>_<columnas>`  |
| Índice                                         | `idx_<tabla>_<columnas>` |

Un nombre de más de 63 caracteres (el límite de Postgres) hace fallar la estrategia y hay que darle un nombre explícito. En las entidades basta con `@Column({ unique: true })`; `@Unique` es para una constraint de varias columnas.

- **Concurrencia:** las operaciones que leen y luego escriben sobre filas compartidas usan transacciones con `pessimistic_write` (`SELECT ... FOR UPDATE`), por ejemplo para que dos requests simultáneos no dejen la instancia sin administrador.
- **Varias filas se bloquean siempre en el mismo orden**, para que dos operaciones cruzadas no se esperen entre sí: primero el conjunto que se revisa, ordenado por `id`, y después la fila que se cambia. Entre tablas, el orden es el del borrado en cascada (mes → sección → fila → ítem): una operación que bloquea una fila y después otra sección, como mover un movimiento, bloquea antes el mes, porque borrar el mes toma las secciones antes que las filas y los dos quedarían esperándose hasta que Postgres aborte uno con un `500`.

## Configuración

- **Un archivo por tema** en `src/common/config/`, cada uno con `registerAs` y una clase de class-validator que lo valida al arrancar.
- **Se inyecta con `ConfigType<typeof xConfig>`** y su `KEY`, o con `xConfig.asProvider()` en los módulos que la consumen (TypeORM y JWT).

## Código

- **La solución más simple que resuelve la tarea.** Sin abstracciones prematuras (tres líneas parecidas son mejor que una abstracción equivocada), sin funcionalidades ni refactors fuera del alcance, y sin capas de compatibilidad cuando se puede cambiar el código directamente.
- **Sin validación defensiva** para casos que el código anterior ya garantiza. Se valida en los bordes: la entrada del usuario (DTOs) y las respuestas de servicios externos.
- **Lo que no se usa se borra.**
- **Los paquetes se agregan, quitan y actualizan con su CLI** (`npm install`, `npm uninstall`), y los scripts con `npm pkg set`. Nunca se edita `package.json` ni `package-lock.json` a mano.
- **Lo que trae Nest antes que código propio, y lo nativo antes que un paquete.** Si Nest, Node o la plataforma ya resuelven algo, se usa eso en vez de escribirlo o sumar una dependencia: `@SerializeOptions` detrás de `@Serialize`, `app.enableCors()` en vez del paquete `cors`, `fetch` en vez de `axios`.
- **Las piezas de Nest se crean siempre con su CLI** (`nest g`), nunca a mano. Un módulo nuevo parte con `nest g resource <nombre>`, y lo que se suma después a un módulo existente (controller, service, guard, pipe…) se genera con su schematic (`nest g controller`, `nest g service`…) para que quede registrado en el módulo.
- **Sin comentarios.** El contexto de una decisión va al commit o a `docs/`. Solo se aceptan directivas que interpreta una herramienta y una línea sobre una regex no trivial.
- **`import type` solo para interfaces y tipos**, nunca para una clase que Nest inyecta o valida (un service del constructor, un DTO de `@Body()` o `@Query()`): se borra al compilar y rompe la inyección o la validación.
- **Imports relativos, sin alias `@`.** `tsc` no reescribe los `paths` en el JS que emite, así que `node dist/main` fallaría con `Cannot find module`; resolverlo pediría `tsconfig-paths` en runtime y un mapeo en Jest y en el CLI de TypeORM.
- **Tipos compuestos como interfaces con nombre**, en su propio archivo bajo `interfaces/` o junto a la pieza que los usa.
- **Los alias de tipo (`type X = ...`) van en archivos `.type.ts`**, nunca dentro del service, DTO, config o filtro que los usa. En un módulo van bajo `types/` (`sections/types/share-type.type.ts`), y en `common/`, junto a la pieza que lo usa. Si el tipo sale de una lista de valores, la constante va en el mismo archivo (`SHARE_TYPES` y `ShareType`).

## Tests

- **Tests solo en `test/`**, nunca dentro de `src/`. Cada test replica en `test/` la ruta del archivo que prueba (`src/users/users.service.ts` se prueba en `test/users/users.service.spec.ts`), y un archivo de test prueba un solo archivo. Hay dos tipos y cada uno corre con su propia config.
- **Tests unitarios** (`.spec.ts`): deterministas, con ids y fechas fijos, y con las dependencias simuladas en `Test.createTestingModule`. No tocan la base.
- **Tests e2e de endpoints** (`.e2e-spec.ts`) en `test/<módulo>/`, uno por recurso. Levantan la app completa con `Test.createTestingModule({ imports: [AppModule] })` y `configureApp()`, la misma configuración que usa `main.ts`, y hacen requests HTTP contra la base de test. Cada endpoint tiene un `describe("METHOD /v1/ruta")` con el contrato: el caso válido y que el cambio quede guardado, cada validación del body, la query y los params con sus bordes, cada rol con y sin permiso, sin sesión, los recursos inexistentes y los de otro usuario, los conflictos, y la respuesta (status, campos y que no salgan datos sensibles).
- **Los e2e prueban también al usuario impredecible:** doble clic y requests simultáneos, repetir una acción ya hecha, actuar sobre algo que otro acaba de borrar o desactivar, actuar sobre la propia cuenta, tipos y formas equivocadas (`null`, arrays, JSON roto, números enormes), texto como lo escribe la gente (espacios, mayúsculas, tildes, ñ, otros alfabetos, emojis, HTML), URLs manipuladas y sesiones que cambiaron mientras trabajaba (usuario desactivado, rol o contraseña cambiados).
- **Infraestructura de los e2e:** cada archivo crea una app y todas las tablas se vacían antes de cada test, así que cada test arma sus propios datos. Las factories insertan directo con el repositorio, con valores únicos en los campos que lo exigen, y las sesiones se arman firmando el token sin pasar por el login, para no pagar el hash en cada test; el login se prueba en su propio spec. Lo que usan varios archivos va a `test/helpers/`, y lo que usa uno solo queda al final de su spec. El global setup aplica las migraciones antes de correr. Los archivos corren uno a la vez porque comparten la base.
- **Entorno de los e2e:** la configuración de test apunta a una base propia, distinta de la de desarrollo, y `.env.test.local` la cambia. El límite de requests se anula reemplazando su storage en la app de test.
- **Cuando dos requests simultáneos compiten**, el test acepta cada resultado válido de la carrera y comprueba lo que no puede romperse, sin asumir cuál gana.
- **No hay tests intermitentes.** Un test que falla en una corrida y pasa en otra es un bug, del código o del test: se busca su causa (estado compartido entre tests, dos registros con el mismo `createdAt`, un orden sin desempate) y se corrige, no se da por bueno porque pasa al repetirlo.
- **Un test que revela un bug** afirma el comportamiento correcto y se marca con `it.failing`. Al corregir el bug, el test pasa a `it`: si sigue como `it.failing`, la suite falla y avisa que ya se corrigió.
