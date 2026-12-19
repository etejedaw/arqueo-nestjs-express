# Frontend

Cómo está escrito el frontend Angular de `apps/web` y por qué: estructura, convenciones, sesión, errores, tests y diseño visual. Sigue la guía de estilo oficial de Angular y trae reglas generales con su razón, no inventarios que crecen con la app. No repite lo que se lee en el código o en `package.json` (versiones, valores de los tokens, opciones de configuración). El contrato con la API está en la colección Bruno de `docs/api/` y sus reglas de errores y de sesión en [`architecture.md`](architecture.md).

## Estructura de carpetas

```
src/
├── app/
│   ├── core/            # singletons: services, interceptors, guards, models (contrato con la API), utils y locale
│   ├── shared/
│   │   ├── ui/          # design system: una carpeta por pieza y un index.ts
│   │   └── utils/       # funciones y pipes que usan varias features (montos, meses, campos)
│   ├── layout/          # shell autenticado, skip link y scroller de página
│   ├── features/        # una carpeta por feature, cargada con lazy loading
│   ├── app.ts
│   ├── app.config.ts    # providers globales
│   └── app.routes.ts    # todas las rutas
├── environments/
├── styles/              # ui.css (wrappers de ng-primitives) y un archivo por tema
├── styles.css           # entrada de Tailwind, registro @theme y utilidades globales
├── test-environment.ts  # lo que jsdom no trae, para todos los specs
├── index.html
└── main.ts
```

- **Sin carpetas globales por tipo.** Fuera de `core/` y `shared/`, todo vive dentro de su feature: componentes, service y tipos propios. Así una feature se lee, se mueve o se borra sin buscar piezas sueltas por el árbol.
- **Las carpetas de `shared/` aparecen cuando algo las usa.** Hoy existen `shared/ui/` y `shared/utils/`; `shared/components/` o `shared/directives/` se crean con su primera pieza compartida, no antes.
- **Una feature es su service y una carpeta por componente.** El service de la feature (HTTP) va en la raíz de `features/<feature>/` y cada componente en su carpeta, con su `.ts` y su `.html` si la plantilla no es inline; los hijos de una página van en `components/` y las demás páginas de la feature, en su propia carpeta junto al service. Así cada pieza reúne sus archivos y el service no queda enterrado entre componentes.

```
features/<feature>/
├── <feature>.ts             # service de la feature (HTTP)
├── <feature>-page/
│   ├── <feature>-page.ts
│   ├── <feature>-page.html
│   └── components/          # hijos de la página, uno por carpeta
└── <feature>-form/
```

## Convenciones Angular

- **Standalone, zoneless y `OnPush`.** Cada componente declara sus `imports` y usa `ChangeDetectionStrategy.OnPush`; la app no carga zone.js. Sin zone.js, lo único que repinta la vista son los signals, así que todo estado que se ve vive en un signal.
- **Signals para el estado, RxJS para HTTP y streams.** `signal` y `computed` para estado local y compartido; los observables quedan para lo que es asíncrono por naturaleza (HTTP, debounce, polling).
- **`inject()`** en vez de inyección por constructor, **signal inputs y outputs** (`input()`, `input.required()`, `output()`), y **`readonly`** en lo que no se reasigna y **`protected`** en lo que solo usa la plantilla. Así la clase dice qué es API pública y qué no.
- **Un input no se llama como un atributo HTML global** (`title`, `hidden`, `lang`, `dir`). Pasado como atributo fijo (`title="..."`), Angular lo entrega al input pero también lo deja en el elemento, y el navegador lo trata como el atributo nativo: con `title` aparece un tooltip sobre todo el componente. Por eso el título de `ui-empty-state` y de `app-error-page` se llama `heading`.
- **Interceptors y guards funcionales** (`HttpInterceptorFn`, `CanActivateFn`), no clases: son funciones que se prueban con `TestBed.runInInjectionContext` sin instanciar nada.
- **Lazy loading con `loadComponent` y `PreloadAllModules`.** El bundle inicial solo trae el arranque; las pantallas se descargan en segundo plano después.
- **Cada ruta tiene `title`** con el formato `<pantalla> · Arqueo`, porque el título del documento es lo primero que anuncia un lector de pantalla al navegar. Si depende de la ruta (`Diciembre 2026 · Arqueo`), es un `ResolveFn`.
- **Un parámetro de ruta inválido cae en el 404 con `canMatch`**, no en una pantalla que después descubre que no sirve: así `/months/1999/13` se comporta como cualquier URL que no existe.
- **Signal Forms** (`form()`, `FormField`, `required`, `email` de `@angular/forms/signals`) para formularios.
- **Sin `ngClass` ni `ngStyle`**: bindings `[class]`, `[class.x]` y `[style.x]`. **Sin `CommonModule`**: se importa solo lo usado, y el build avisa con `NG8113` cuando sobra un import.
- **Plantilla inline en componentes chicos y `templateUrl` en los grandes.** Una página que crece se parte en hijos dentro de `features/<feature>/components/`.
- **`httpResource` se lee con `hasValue()` antes de `value()`**, porque `value()` lanza cuando el recurso está en error.
- **Espacios entre elementos inline:** Prettier junta los elementos inline y se come los espacios entre ellos. En una frase con enlaces intercalados se usa un separador explícito `{{ " " }}`.
- **Sin comentarios en el código**, igual que en la API: el contexto de una decisión va a este documento o al commit.

## Patrones clave

- **La lógica HTTP va en services.** Los componentes no inyectan `HttpClient`, así una pantalla se prueba con un doble del service y el contrato con la API vive en un solo lugar.
- **Páginas vs. componentes reutilizables.** Las páginas orquestan estado y HTTP; `shared/` solo recibe inputs y emite outputs.
- **Dependencias en una sola dirección.** `core/` y `shared/` nunca importan de `features/`, y dos features nunca se importan entre sí: lo que ambas necesitan sube a `core/services/` (con su `.model.ts` al lado) o a `shared/`. Es la misma regla de los módulos de la API: una feature se puede borrar sin romper otra.
- **El frontend no calcula derivados.** Si un diseño necesita un dato que el endpoint no envía (un total, un saldo), se amplía la API con un cambio aditivo; el frontend no lo arma con llamadas extra ni con aritmética propia. Las reglas del negocio viven en la API y en [`business-rules.md`](business-rules.md), no duplicadas en la vista.
- **Los nombres de los contactos se piden aparte y solo si hacen falta.** La API manda el `id` del contacto en las filas y secciones, así que el mes carga la lista de contactos únicamente cuando algo de ese mes tiene uno, y sin bloquear la vista: si la lista falla o todavía no llega, la fila dice que tiene un contacto asignado, sin nombre. Un mes que no se puede leer por no saber un nombre sería peor.
- **Lo que ya está asignado a un contacto desactivado se sigue mostrando, marcado como desactivado**, y no se ofrece ningún otro desactivado. Un selector que lo escondiera haría parecer que la fila no tiene contacto.
- **Un campo que depende de otro aparece cuando aplica o cuando ya tiene un valor** (el contacto del resto, si mi parte no es todo). Así el editor no se llena de campos que no aplican y nunca se guarda algo que el usuario no ve.
- **Lógica compartida en funciones `injectX()`**, dentro de la feature dueña o en `shared/utils/` si la usan varias. No se copia de página en página.
- **Un componente compartido es el único dueño de lo que encapsula.** Botones, inputs, avisos, estados vacíos y toasts se usan desde `shared/ui/` en vez de armarlos a mano; si falta una variante, se agrega a la pieza. Lo mismo vale para el diálogo: `UiDialog`, abierto con `DialogService`, es el único diálogo de la app, sin `ngpDialog` ni overlays propios, así foco, escape, fondo y animación se arreglan en un solo lugar. Cuando lo abre el manager de ng-primitives, `UiDialog` no se mueve a `body`: el manager solo expone su propio overlay y, al abrirse otro encima (el calendario de un date picker), le pondría `aria-hidden` al diálogo entero.
- **Hoja inferior o popover lo decide `ViewportService`**, con el mismo corte que usa `UiDialog` para pasar a hoja (`md:`). Así el menú `⋯`, el calendario y el diálogo cambian de forma juntos y no queda un popover dentro de una hoja.
- **`shared/ui/` solo trae piezas que algo usa.** Se portan o se crean cuando una pantalla las necesita, con su spec; una pieza sin uso es código que nadie prueba en contexto.

## Sesión y autenticación

La API entrega un access token corto en el body y un refresh token en la cookie `refresh_token` (`HttpOnly`, `Path=/v1/auth`); el detalle está en [`architecture.md`](architecture.md#autenticación-y-permisos) y en `docs/api/auth`.

- **El access token vive solo en memoria**, en un signal privado de `AuthService`, nunca en `localStorage` ni en `sessionStorage`. Un script inyectado no puede leer lo que no está en un almacenamiento accesible, y el refresh token ya es invisible para el JS por ser `HttpOnly`. El costo es que cada pestaña nueva y cada recarga parten sin token, y eso lo resuelve el arranque.
- **Al arrancar, `provideAppInitializer` llama a `POST /auth/refresh`** y, si responde, carga el perfil con `GET /users/me` antes de resolver la primera ruta. Si falla, la app arranca como invitado sin mostrar error: sin cookie el refresh responde `401`, que es el caso normal de alguien que no inició sesión.
- **Las llamadas de auth van con `withCredentials: true`** (login, refresh y logout), y refresh y logout van sin body, como pide Bruno. Aunque la API está en el mismo origen y el navegador mandaría la cookie igual, dejarlo explícito hace que la sesión siga funcionando si algún día la API pasa a otro origen del mismo sitio.
- **El perfil sale de `GET /users/me`**, porque el login solo entrega el token. Un perfil que no carga después de un login correcto no bloquea la entrada: la sesión es válida y la vista muestra lo que tiene.
- **`authInterceptor` agrega `Authorization: Bearer` solo a las peticiones que empiezan con `environment.apiUrl`.** El token no viaja a otros orígenes ni a archivos estáticos aunque alguien haga una petición absoluta.
- **Un solo refresh compartido por pestaña.** `errorInterceptor`, ante un `401` de una petición que no es de `/auth/`, lanza un refresh y reintenta la petición con el token nuevo. Todas las peticiones que reciben un `401` mientras tanto esperan ese mismo refresh, guardado a nivel de módulo en un `AsyncSubject`: así sobrevive a que se cancele la petición que lo lanzó (una página que se abandona) y una petición que llega tarde todavía lo encuentra. Un refresh que termina sin token cuenta como rechazado: cierra la sesión en vez de reintentar con un `Bearer` vacío.
- **El refresh se serializa entre pestañas con `navigator.locks`** (lock `arqueo-refresh`), con caída a un `POST` simple si el navegador no lo implementa. La API rota el refresh token en cada uso; con el lock, la segunda pestaña espera a que termine la primera y su `POST` sale con la cookie nueva.
- **Un `409` del refresh se reintenta una vez.** Dentro de la ventana de gracia de 30 segundos la API responde `409 REFRESH_TOKEN_ALREADY_ROTATED` a un token recién rotado: otra pestaña se adelantó y el navegador ya tiene la cookie nueva, así que repetir el `POST` funciona. Un segundo `409` ya no se explica por una carrera y cuenta como rechazo.
- **Solo un rechazo cierra la sesión.** Un refresh rechazado con `401` o `403` limpia el estado y va a `/login`. Un `0`, un `429` o un `5xx` propagan el error sin tocar la sesión, porque el servidor caído o saturado no dice nada sobre si la sesión sigue viva y cerrarla haría perder el trabajo en curso.
- **`authGuard` manda al invitado a `/login?returnUrl=<url pedida>`** y **`guestGuard` manda al que ya tiene sesión al inicio.** El login vuelve al `returnUrl` solo si es una ruta interna (empieza con `/`, no con `//` ni `/\`, y no es `/login`): cualquier otra cosa lleva al inicio, para que un enlace armado no use el login como redirección abierta.
- **El logout espera la respuesta antes de limpiar el estado local**, y lo limpia igual si la API no responde. Si se limpiara antes y el `POST` no llegara, la cookie seguiría viva y la siguiente recarga devolvería la sesión que el usuario creyó cerrar.

## Errores de la API

- **El frontend muestra los errores en español con un mapa `code` → mensaje** (`core/utils/error-messages.ts`). La API responde `{ statusCode, code, message, details? }` con `message` en inglés porque habla un solo idioma, y el `code` es estable justamente para que el cliente decida qué mostrar.
- **Si un `code` no está en el mapa, se muestra el `message` de la API.** Un error nuevo de la API se ve de inmediato, aunque en inglés, en vez de quedar como un genérico que no dice nada; agregarlo al mapa es la tarea que queda pendiente. Si la respuesta no trae el formato de la API (un proxy caído, un HTML), cada pantalla pasa su mensaje de respaldo, y un fallo de red (`status 0`) tiene su propio mensaje.
- **Un `code` nuevo en la API se agrega al mapa en el mismo cambio.** El spec del mapa compara sus claves con la lista de códigos que hoy envía la API, así que el olvido se nota.
- **`errorInterceptor` avisa con un toast los `409`, `422` y `429`**, con el mensaje del mapa. Son errores que pueden salir de cualquier pantalla y que el usuario tiene que ver aunque la pantalla no los maneje. El refresh y el logout corren en segundo plano y no muestran toast.
- **Las pantallas no repiten lo que el interceptor ya avisó.** Para el resto usan `reportHttpFailure(toast, error, mensaje)` (`core/utils/http-failure.ts`), que se calla si el status es de los que avisa el interceptor (`isToastedByErrorInterceptor`) y si no muestra el mensaje del mapa o el de la pantalla. Así no hay listas de status repetidas por pantalla.
- **El login muestra todos sus errores en su propio aviso**, también el `429`: vive fuera del shell, donde no hay contenedor de toasts, así que el toast del interceptor no llega a verse.
- **Los `details` de un `422` no se muestran tal cual**, porque sus mensajes vienen en inglés. Un formulario valida en el cliente con mensajes propios antes de enviar, y si aun así llega un `422`, el toast dice que hay campos con valores no válidos.

## Idioma y locale

- **La interfaz está en español** y `index.html` declara `lang="es"`, para que el lector de pantalla pronuncie bien y el navegador no ofrezca traducir.
- **El locale es `es-CL`**, registrado con `registerLocaleData` y provisto como `LOCALE_ID`, con `CLP` como `DEFAULT_CURRENCY_CODE`. Los pipes de Angular formatean entonces los montos como `$2.000.000`, sin decimales porque el peso chileno no los usa, las fechas con meses en español y los miles con punto. Un negativo sale como `$-15.000`, que es el formato de CLDR para `es-CL`.
- **Los montos van con `tabular-nums`**, para que las cifras de una columna queden alineadas y se puedan comparar de un vistazo.
- **Los totales de entradas y salidas llevan `+` o `−`** (el signo menos tipográfico) según el dinero entre o salga, porque el color solo no basta; un monto suelto sigue el formato de CLDR. Los porcentajes se muestran como los manda la API, con su decimal, y "<1%" entre 0 y 1: redondearlos en el cliente sería otro cálculo.
- **El mes actual se calcula en hora de Santiago**, no en la del navegador, porque las fechas del negocio se cuentan así ([`business-rules.md`](business-rules.md)): alguien de viaje sigue viendo el mes de sus cuentas.
- **Los nombres de los `it` van en inglés**, como el código; lo que el usuario lee va en español.

## Desarrollo local

- **La API se sirve desde el mismo origen que la web.** `environment.apiUrl` es `/v1` en desarrollo y en producción, y en `ng serve` el `proxy.conf.json` manda `/v1` a `http://localhost:3000`. Sin CORS no hay preflight en cada petición, y la cookie del refresh (`SameSite=Strict`, `Path=/v1/auth`) viaja sin configuración extra. En producción, el servidor que sirve la web hace lo mismo que el proxy.
- **Hay un solo archivo de entorno**, porque desarrollo y producción hoy no difieren. Si algún valor llega a diferir, se suma `environment.production.ts` con su `fileReplacements`.

## Tests

Los specs usan Vitest con jsdom a través de `@angular/build:unit-test`. Cada spec vive junto al archivo que prueba (`*.spec.ts`) y `describe`, `it`, `expect` y `vi` son globales.

- **Entorno común.** `src/test-environment.ts` (opción `setupFiles` del target `test`) completa lo que jsdom no implementa y la app necesita: `Element.prototype.getAnimations`, que ng-primitives llama al cerrar un toast, y `scrollIntoView`, `scrollBy` y `scrollTo`. También borra los contenedores de toasts después de cada test. Ningún spec define ni borra esos stubs por su cuenta: un toast que se cierra cuando su spec ya terminó caería en otro archivo y rompería la corrida según el orden.
- **Deterministas.** Un spec no depende de cuánto tarda la máquina: el reloj se fija cuando el código mide tiempo, y las esperas fijas solo sirven para comprobar que algo no ocurre. Un cambio en la suite se valida con tres corridas seguidas en verde; un test que falla a veces es un bug que se busca, no se reintenta. Sin zone.js, lo que se pinta después de algo asíncrono se consulta con `findBy*` o `waitFor`, nunca con `getBy*`, que lee antes de que llegue.
- **Services HTTP:** `provideHttpClient()` + `provideHttpClientTesting()` y `HttpTestingController`. Cada test comprueba URL, método, body, `withCredentials` y el mapeo de la respuesta, y `afterEach` llama a `httpTesting.verify()`.
- **Guards e interceptores funcionales:** los guards corren con `TestBed.runInInjectionContext` y un `AuthService` falso; las redirecciones se comparan con `router.serializeUrl`. Los interceptores se prueban a través de `HttpClient` con `provideHttpClient(withInterceptors([...]))`.
- **Estado de módulo:** el refresh compartido de `errorInterceptor` vive a nivel de módulo, así que todo test que dispara un `401` termina el refresh (`next` + `complete`, o `error`); desuscribirse no alcanza, porque el refresh sobrevive a propósito a la cancelación.
- **Componentes:** `TestBed.createComponent`, inputs con `fixture.componentRef.setInput` y `fixture.detectChanges()` después de cada interacción. Se prueba lo que se renderiza y los outputs, no los métodos internos. Los servicios con estado o efectos (sesión, toasts) se reemplazan con `{ provide: X, useValue: {...} }` y `vi.fn()`, y las APIs que jsdom no trae (`ResizeObserver`, `navigator.locks`) se stubean con `vi.stubGlobal` y se restauran con `vi.unstubAllGlobals()`.

### Tests de interacción

Los `<pantalla>.interaction.spec.ts` simulan a un usuario en una pantalla entera con `@testing-library/angular`, `@testing-library/user-event` y los matchers de `@testing-library/jest-dom`, que cada spec activa con `import "@testing-library/jest-dom/vitest";` en la primera línea.

- **Render:** si el recorrido cruza pantallas (login y redirección), se renderiza un host con `<router-outlet />` y rutas reales. La ruta inicial con query params se pasa como `initialRoute: router => router.parseUrl(url)`, porque el string que acepta Testing Library no decodifica los valores (`%2F403` llegaría literal).
- **Consultas por rol y nombre accesible** (`getByRole("button", { name: "Entrar" })`, `getByLabelText("Contraseña")`), que es como encuentra los controles quien usa un lector de pantalla.
- **Aserciones sobre la API:** además de lo visible, cada recorrido comprueba lo que llegó al servidor simulado (el body del login), guardado en arreglos que se vacían en `beforeEach`.
- **API simulada con estado:** `provideHttpClient()` + `provideHttpClientTesting()` y una función `answer(req)` que responde cada petición como la API (lista, filtra, aplica `POST`, `PATCH` y `DELETE` sobre un arreglo local) y lanza `Unexpected request` para cualquier URL que no conozca. `answerPending()` responde en rondas todo lo pendiente (`httpTesting.match(() => true)`), porque una respuesta dispara otras peticiones, y `untilVisible(assertion)` envuelve `waitFor` y responde lo pendiente en cada intento. `afterEach` responde lo que quede y llama a `httpTesting.verify()`.
- **Diálogos:** `DialogService` los monta en `document.body`; se buscan con `screen.findByRole("dialog", { name })` y, al cerrarse, desaparecen del DOM.
- **Popovers y menús:** el contenido de un overlay de ng-primitives se renderiza de forma reactiva, así que los atributos que ponen sus primitivos (`aria-multiselectable`, `aria-activedescendant`) aparecen un ciclo después de abrirlo. Tras abrirlo, `await fixture.whenStable()` antes de leerlos o de navegar con el teclado.
- **Controles repetidos:** jsdom no aplica Tailwind y renderiza a la vez la versión de escritorio y la de mobile, así que un control puede aparecer dos veces. Se acota al contenedor con `within(...)` (también cuando el mismo control se repite por fila) en vez de tomar el primero a ciegas.
- **APIs que jsdom no trae** (`matchMedia`, `IntersectionObserver`) se stubean igual que `ResizeObserver`, con `vi.stubGlobal` y `vi.unstubAllGlobals()`.
- **Fechas:** para elegir una fecha como un usuario se usan los helpers de test del date picker (`pickCalendarDate`), que llegan a otro mes con la vista de mes y año. Un mensaje de error de campo se busca con `selector: "ui-field-error span"`, porque el texto va en un `span` junto al ícono.
- **Toasts:** se monta `UiToastContainer` y se registra el fixture como componente raíz con `TestBed.inject(ApplicationRef).components.push(fixture.componentRef)`, porque `NgpToastManager` busca el `ViewContainerRef` en `applicationRef.components[0]`.

## Nombres

- Archivos en `kebab-case`. Componentes y el service principal de una feature sin sufijo (`login.ts`, `auth.ts`); guards e interceptors con sufijo (`auth.guard.ts`, `error.interceptor.ts`).
- Los tipos del contrato con la API viven en `core/models/`. El resto de las `interface` y de los `type` que describen un objeto van en un `<archivo>.model.ts` junto al archivo que los usa, nunca dentro de un componente, service o guard; los derivados de una constante y los tipos locales de un spec se quedan donde están.
- Selectores con prefijo `app-` o `ui-` (lo valida ESLint). Las piezas de `shared/ui/` que extienden un elemento nativo usan selector de atributo (`<button uiButton>`, `<input uiInput>`), para conservar la semántica y la accesibilidad del elemento.
- Cada pieza de `shared/ui/` vive en `shared/ui/<nombre>/` con archivo `ui-<nombre>.ts` y clase `Ui<Nombre>`, y se exporta desde `shared/ui/index.ts`. Dentro de `shared/ui/` las piezas se importan por ruta directa, no por el `index`, para no crear ciclos.
- URLs en `kebab-case`.

## Diseño visual

### Temas y tokens

- **Los tokens se registran en `@theme` de Tailwind dentro de `src/styles.css`** (`--color-*`, `--font-*`, `--radius-card`, `--text-*`, `--shadow-*`) y el tema los redefine en `styles/themes/<id>.css`, en un bloque `:root[data-theme="<id>"]`. Las clases usan siempre los tokens (`bg-surface`, `text-brand`), nunca hex sueltos, para que un tema nuevo cambie la app entera tocando un solo archivo.
- **Hay un solo tema, `arqueo-dark`**, aplicado con `data-theme` en el `<html>` de `index.html`. El mecanismo de Completr queda listo, pero sin selector ni servicio de temas: no se construye lo que todavía no se usa.
- **La paleta es oscura y propia:** base pizarra (`canvas`, `sidebar`, `surface`, `surface-hover`, `input-bg`), líneas pizarra con alfa (`line`, `line-hover`), texto en tres niveles (`fg`, `fg-secondary`, `fg-muted`) y marca teal. Un solo tema oscuro porque la app se usa para revisar números con calma, a cualquier hora, y un fondo oscuro de bajo brillo cansa menos en sesiones largas.

| Token                              | Uso                                                                                          |
| ---------------------------------- | -------------------------------------------------------------------------------------------- |
| `brand`, `brand-hover`             | Acentos y texto de marca. Cumplen 4.5:1 sobre `canvas`, `surface` y `surface-hover`          |
| `brand-solid`, `brand-solid-hover` | Superficies rellenas con texto blanco (botón primario, marca). Cumplen 4.5:1 con el blanco   |
| `brand-subtle`, `brand-glow`       | Fondos translúcidos y halos                                                                  |
| `success`, `warning`, `danger`     | Completado, advertencia y error o acción destructiva                                         |
| `info`                             | Información neutra                                                                           |
| `income`, `expense`                | Montos positivos (ingresos) y negativos (gastos). Solo para eso, nunca para estados de la UI |

- **Texto secundario y atenuado también cumplen 4.5:1** sobre los tres fondos, y la jerarquía `fg` > `fg-secondary` > `fg-muted` sigue siendo visible. Al tocar un color se recalculan los contrastes, también el del blanco sobre `brand-solid`.
- **Los colores que identifican un rol son un token propio y no se reutilizan.** `income` y `expense` no son `success` y `danger`: un gasto no es un error, y si compartieran color un aviso de error se leería como un monto, o al revés.
- **Datos con color: nunca solo color.** Un monto siempre lleva su signo y su etiqueta, porque una persona con daltonismo no distingue `income` de `expense` solo por el tono.
- **Sombras como tokens** (`--shadow-*`), negras con alfa y sin variar por tema. Una sombra escrita con `shadow-[...]` que se usa en más de un sitio pasa a token.
- **Superficies y bordes con sus tokens**, nunca blanco o negro con alfa (`bg-white/[0.03]`), porque no se adapta al tema. Un hover sobre una fila usa `hover:bg-surface-hover`.
- **La raíz mide 14px** (`html { font-size: 14px }`), así que las clases en rem de Tailwind salen un 12,5% más chicas: `h-11` mide 38,5px y `gap-2` mide 7px. Los tamaños mínimos (44px táctiles, separaciones de 8px) se escriben en px: `min-h-[44px]`, `gap-[8px]`.

### Tipografía

- **Inter para el texto (`font-sans`) y Space Grotesk para títulos y cifras destacadas (`font-display`).** Inter tiene cifras tabulares y se lee bien en tamaños chicos; Space Grotesk da carácter a los títulos sin perder legibilidad.
- **Autoalojadas en `public/fonts/`**, solo los subconjuntos latin y latin-ext, con `font-display: swap` y su licencia OFL (`*-OFL.txt`) al lado. No se cargan fuentes de terceros: no hay una petición a otro dominio que filtre visitas ni que bloquee el render, y la licencia OFL exige acompañar los archivos con su texto. Se sacan de los paquetes de Fontsource con `npm pack` y no quedan como dependencia.
- **Tamaños fuera de la escala de Tailwind como tokens `--text-*`** (`text-micro`, `text-tiny`, `text-caption`, `text-compact`, `text-lead`), sin `--line-height` propio. Un `text-[...]` que aparece tres veces o más pasa a token.
- **El input mide 16px en mobile**, porque Safari en iOS hace zoom al enfocar un campo con texto más chico.

### Shell

- **El shell autenticado es una topbar con la marca, que lleva al mes actual, la navegación, el nombre del usuario y cerrar sesión**, igual de usable en mobile: el nombre se trunca y los enlaces y el botón quedan solo con ícono, con su nombre accesible intacto. La navegación crece con las pantallas; no se dibujan secciones que todavía no existen.
- **El scroll vive en `main`** (`appPageScroller`, clase `.page-scroller`, contenedor de consultas `page`) y cada página va dentro de `.page-shell`. `.page-scroller` es `position: relative`: sin eso, un elemento `absolute` sin ancestro posicionado (como un `sr-only`) se ubica contra la ventana, estira el documento y aparece un segundo scroll.
- **El scroll de página lo maneja `appPageScroller`, no el router.** `withInMemoryScrolling` solo mueve la ventana y la app hace scroll dentro de `main`. La directiva vuelve arriba en cada navegación nueva, restaura la posición al ir atrás o adelante, deja las URLs con fragmento a la lógica de anclas y no mueve el scroll cuando solo cambian los query params de la misma ruta (filtros, pestañas).
- **`app-skip-link` es lo primero que se enfoca con Tab** y lleva el foco a `main`, para que quien navega con teclado no recorra la topbar en cada página.
- **Medidas del shell como variables CSS** en `styles.css` (alto de la topbar, ancho máximo y padding de página).
- **Toda la configuración de los toasts vive en un solo objeto (`TOAST_CONFIG`) y hay un solo contenedor, montado en el shell.** `ng-primitives/toast` se carga con `import()` dinámico cuando el navegador está libre, para sacarlo del bundle inicial, así que no hay `provideToastConfig` en `app.config.ts`. El contenedor se desregistra al destruirse: fuera del shell un toast se descarta en vez de dibujarse con una plantilla muerta. Dos toasts con el mismo contenido no se apilan: el nuevo reemplaza al anterior.

### Utilidades globales (`src/styles.css`)

| Utilidad          | Qué hace                                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------------------------- |
| Variante `tap:`   | Aplica en pantallas de menos de 640px **o** con puntero táctil. Se usa para tamaños táctiles (`tap:min-h-[44px]`) |
| `pointer-coarse:` | Solo para mostrar u ocultar según el puntero, nunca para tamaños                                                  |
| `.tap-area`       | Amplía el área táctil a 44px con un `::after` invisible, sin cambiar el tamaño visual                             |

- **El design system (`styles/ui.css`) ya da 44px** bajo 768px o con puntero táctil a botones y botones de ícono, y el input mide 44px en todos los anchos. Los elementos propios usan `tap:` o `.tap-area`.
- **No se pone `isolate` en `<main>`**: crea un contexto de apilamiento que rompe el de las hojas inferiores (`UiBottomSheet`), que quedarían atrapadas bajo el contenido de la página.
- **`styles/ui.css` no está en una capa de cascada**, así que sus reglas ganan a las utilidades de Tailwind: para cambiar tamaño, borde o fondo de un `uiButton` o un `uiInput` hace falta `!` (`!pl-10`).

### Patrones de composición

- **Eyebrow + título:** un eyebrow en mayúsculas con color de marca y debajo el título en `font-display font-bold tracking-tight`. El eyebrow es la directiva `uiEyebrow` con su tono, nunca clases escritas a mano, y las etiquetas de formulario usan `uiFieldLabel`.
- **Estados completos:** el esqueleto tiene la forma real del contenido (nunca "Cargando..."). El vacío lleva ícono, título y texto, y una acción solo si existe de verdad: un botón que no lleva a ningún lado es peor que ninguno. El error explica qué pasó y ofrece una salida.
- **Hero o barra: el lugar de un control lo decide si cambia datos o solo la vista.** En las acciones del hero van las que crean o cambian datos: como máximo una primaria y una secundaria, y el resto en un menú de acciones `⋯` (`UiActionMenu`). En la barra va lo que solo cambia cómo se ve la lista (periodo, filtros, orden, modo de vista), siempre en el mismo orden. Un control queda en la misma zona en escritorio y en mobile; en mobile se adapta (fila completa, hoja inferior), no se muda.
- **Barra de herramientas fija:** `sticky top-0` dentro de `main`, que ya empieza bajo la topbar porque el scroll vive en `main`, con fondo `canvas` translúcido y `backdrop-blur`. Si el scroll se mudara a la ventana, se pega con `top-[var(--topbar-height)]`.
- **Navegación con enlaces reales** (`routerLink`), no botones con `router.navigate`. Los botones quedan para acciones; así el clic con la rueda, "abrir en otra pestaña" y el lector de pantalla funcionan como el usuario espera.
- **Fechas con el date picker del design system** (`UiDatePicker`), nunca con `<input type="date">`: el nativo muestra el formato y el calendario del sistema y no sigue el tema.

### Fechas

- **Los límites se llaman `minDate` y `maxDate`**, porque Angular no deja enlazar `min` y `max` junto a `[formField]` (NG8022). Un par desde y hasta pasa cada extremo como límite del otro, así nunca queda el desde después del hasta.
- **Saltar de mes y año:** el título del calendario es un botón que cambia los días por `UiMonthYearGrid` dentro del mismo panel (`UiCalendarPanel`), sin otro popover ni otra hoja. Elegir un año deja la vista abierta y elegir un mes vuelve a los días; en esa vista las flechas avanzan por año. Navegar solo mueve el día enfocado: no cambia el valor. La misma cuadrícula sirve a cualquier otro selector de mes, no se arma otra.
- **El calendario tiene alto fijo:** los días siempre ocupan 6 semanas y el cuerpo del panel mide lo mismo en las dos vistas. Ese alto se define una sola vez, en el `host` de `ui-calendar-panel`, a partir de `--calendar-day-size`; lo que se agregue al panel se adapta a él, y solo la lista de años hace scroll. Así abrir la vista de mes y año no hace saltar el popover ni la hoja.
- **Foco al cambiar de vista:** abrir la vista enfoca el mes mostrado, elegir un mes enfoca el día y cerrar con el título deja el foco en el título. Las flechas de año usan `disabled="soft"` en el límite para no perder el foco al deshabilitarse.
- **La etiqueta del date picker va afuera**, con `<label uiFieldLabel [for]>` apuntando a su `triggerId`, sin `uiFormField` ni `uiLabel`, que reescriben el `for` hacia un control de ng-primitives.

### Formularios

- **Validación en el cliente con mensajes en español** (`required`, `email` de Signal Forms con `message`). El error de un campo aparece cuando el campo fue tocado o al intentar enviar, no mientras se escribe por primera vez.
- **El botón de enviar no se deshabilita por campos inválidos.** Al enviar con errores se marcan todos los campos como tocados, se muestran sus mensajes y el foco va al primer campo inválido: un botón deshabilitado no explica qué falta, y quien usa teclado o lector no sabe por qué no responde.
- **Errores de campo con `UiFieldError`**, enlazado por `aria-describedby`, con `aria-invalid` en el campo. No tiene rol por defecto para que el lector no lo anuncie dos veces; `announce` le pone `role="alert"` cuando el error llega con el foco en otro lado. El error de una acción que no pertenece a un campo (credenciales incorrectas) va en un `ui-alert`.
- **Un error del servidor se oculta en cuanto el usuario cambia el valor que lo produjo**, comparando contra una foto de los valores enviados, y reaparece si vuelve a ese valor. Así el aviso no queda mintiendo sobre datos que ya cambiaron.
- **Un `PATCH` lleva solo los campos que cambiaron**, comparando contra lo que se cargó, y si nada cambió no hay petición. Con `scope=following` la API propaga a los meses siguientes todo lo que llega, así que mandar un campo sin cambios pisaría lo que se editó a mano en esos meses.
- **Un subformulario es un `fieldset`, nunca un `<form>` anidado** (un ítem dentro del editor de su fila). El HTML no permite formularios anidados, así que su Enter se maneja en sus propios campos.
- **Doble envío:** todo handler que envía algo empieza comprobando el flag de envío y sale si ya hay uno en curso. Deshabilitar el botón no basta, porque Enter dentro de un campo envía igual. Mientras envía, el botón cambia su texto y lleva `aria-busy`.
- **Campos con los atributos que ayudan al navegador y al teclado del celular:** `autocomplete` (`email`, `current-password`), `type` e `inputmode`, y `autocapitalize="none"` en el email.

### Patrones de interacción

- **Mobile primero:** toda acción se puede hacer con el dedo y nada depende solo del hover. Mostrar u ocultar se decide por **tamaño de pantalla y puntero a la vez** (`max-sm:` y `pointer-coarse:`), nunca solo por puntero: un navegador angosto con mouse tiene que funcionar igual que un celular.
- **En mobile se adapta el formato de la vista, no se reemplaza** por otro. Si el diseño de escritorio ya funciona, se conserva y solo se adapta mobile.
- **Un 404 de algo que ya no existe se trata como "no existe":** un recurso borrado en otra pestaña o ajeno (la API responde `404` en vez de `403`) quita la fila o muestra el estado vacío. Un `5xx` o un fallo de red muestran un estado de error con reintento, nunca el vacío ni "no encontrado".
- **Las opciones de un menú aparecen debajo del disparador o en la hoja, nunca sobre el contenido**, para no tapar lo que el usuario está mirando ni el propio disparador.
- **En filas y tarjetas, escritorio muestra íconos** (32px, 44px con `tap:`) **y mobile un menú `⋯` solo con ícono** (`UiActionMenu`) **que abre una hoja con las acciones con texto.** Los íconos sueltos son demasiado chicos para el dedo y no caben varios en una tarjeta angosta.
- **Acciones destructivas:** las irreversibles piden confirmación con un diálogo de tono `danger`, nunca con una confirmación en línea suelta, que se pulsa sin leer y no se anuncia como diálogo. Dentro de un diálogo abierto la confirmación reemplaza su pie ("¿Eliminar esta fila?"), con el foco en el botón de confirmar y el texto anunciado, en vez de apilar un segundo diálogo encima del primero.
- **Doble envío en toggles por fila:** un interruptor o chip por fila que envía al cambiar usa un helper `injectX()` que guarda las claves en vuelo e ignora un segundo cambio de la misma fila hasta que responde la primera petición. El flag de envío del formulario no sirve aquí, porque hay una petición por fila. Mientras guarda, la pieza queda en `busy` (`UiCheckbox` con `busy` no cambia), para que su estado interno no se separe del que se pidió.
- **Respuestas desordenadas:** una carga que depende de un parámetro (ruta, mes, filtro) cancela la anterior (`rxResource`, `switchMap` o una `Subscription` que se cancela al recargar), para que una respuesta lenta del valor viejo no pise la del nuevo. Toda suscripción manual lleva `takeUntilDestroyed`.
- **Las páginas de error (`/403` y la ruta comodín para 404) viven dentro del shell autenticado.** Un invitado que pide una ruta inexistente pasa primero por el login y después ve el 404, en vez de un 404 sin contexto que no le dice que necesita entrar.

## Proceso de diseño y verificación

- Cada decisión de UI, por chica que sea, se respalda con guías de UX y con la documentación actual de Angular, Tailwind y ng-primitives, no con lo que uno recuerda.
- Un cambio visual se verifica en tres casos: escritorio con mouse (1440×900), navegador angosto con mouse (390px) y celular táctil emulado (390×844). En cada uno se revisa que no haya objetivos táctiles de menos de 44px, desbordamiento horizontal ni errores de consola.
- Antes de dar por terminado un cambio en `apps/web`: `npm run typecheck`, `npm run build` sin warnings ni budgets superados y la suite de tests en verde.
