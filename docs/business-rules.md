# Business Rules

Cómo lleva sus finanzas quien usa Arqueo. Son los hechos del negocio que el código implementa y que explican sus decisiones: si una de estas reglas cambia, cambia el código. Cada regla dice qué implica en el sistema; el cómo técnico está en [`architecture.md`](architecture.md). Una regla explica una decisión del código que sin ella sería ambigua; lo que se entiende leyendo el código, como los campos de una entidad o el valor de un límite, no va aquí. Cada regla nombra la decisión que explica, sin detallar cómo se implementa, y dice lo que hace el backend, no cómo lo muestra una pantalla. Lo que todavía no se construye (contactos, series, boletas, correos, integraciones) es planificación y no va aquí.

## La instancia y sus cuentas

- **Arqueo no es un servicio público: cada instancia la monta alguien para sí y para quienes elija.** Por eso no hay registro: el administrador crea las cuentas. Una instancia que arranca sin ningún administrador activo crea uno con una contraseña generada, que muestra una sola vez en el log de arranque; si no puede crearlo, la API arranca igual, para que se arregle en la base sin dejar la instancia caída.
- **Las finanzas de cada persona son solo suyas.** Por eso cada dato financiero tiene un dueño y nadie más lo ve, tampoco el administrador: administra cuentas, no finanzas. Un administrador también lleva sus propias finanzas, así que tiene lo mismo que un usuario más la administración de cuentas.
- **La instancia siempre necesita a alguien que la administre.** Puede haber varios administradores, y uno puede quitarle el rol, desactivar o borrar a otro, pero no al último administrador activo.
- **Una persona se identifica por su email**, aunque esté desactivada. Por eso no puede haber dos cuentas con el mismo email, y a quien vuelve se le reactiva la cuenta en vez de crearle otra. El email solo lo cambia el administrador.
- **Una cuenta se da de baja de dos formas:** desactivarla quita el acceso y se puede revertir; borrarla es definitivo y se lleva todas sus finanzas.
- **El administrador entrega las contraseñas, no las elige.** La contraseña inicial y la de un reseteo se generan y se le muestran una sola vez para que se la haga llegar a la persona. Mientras esa contraseña no viaje por correo, el administrador la ve y podría entrar como el usuario: es un riesgo que se acepta en esta etapa. A una cuenta desactivada no se le resetea la contraseña: primero se reactiva.
- **Cambiar la contraseña propia solo exige tener la sesión abierta**, sin pedir la actual. El costo aceptado es que un token válido de la cuenta, como una sesión abierta en otro equipo, basta para cambiarla y dejar fuera al dueño.
- **Una contraseña se cambia cuando alguien más pudo conocerla.** Por eso cambiarla, por cuenta propia o con un reseteo del administrador, cierra todas las sesiones de la cuenta, también la de quien la cambia: ninguna sesión abierta antes del cambio sigue sirviendo, y se vuelve a entrar con la contraseña nueva.

## Moneda y hora

- **Quien usa Arqueo vive en Chile y lleva sus cuentas en pesos chilenos.** Por eso los montos son enteros, sin decimales ni otras monedas, y las fechas se cuentan en hora de Santiago.

## Los meses

- **Las finanzas se llevan mes a mes, y cada mes es de una sola persona.** Por eso el mes es la raíz de los datos financieros: todo lo demás cuelga de él.
- **Arqueo parte con el estado actual, sin migrar la historia, y sirve también para proyectar.** Por eso se puede crear cualquier mes, pasado o futuro, y no hay que crearlos en orden.
- **Un mes nuevo parte como el anterior.** Por eso, al crear un mes, se copian las secciones del mes existente más cercano: el anterior más reciente o, si no hay, el siguiente. El primer mes de un usuario parte vacío, sin secciones predefinidas: cada persona arma las suyas.

## Las secciones

- **Cada mes agrupa sus montos en secciones de ingreso o de egreso, y lo que cambia en un mes no debe reescribir los anteriores.** Por eso las secciones son de cada mes: cambiar el nombre o la configuración de una sección afecta solo ese mes y los que se creen copiándolo después.
- **Una misma sección tiene que poder seguirse a lo largo de los meses, aunque cambie de nombre.** Por eso cada sección tiene un código que la une con la del mismo código en otros meses: sale del nombre al crearla y no cambia al renombrarla, para que un cambio de nombre no corte su historia. Al crear una sección, quien la crea elige con cuál de los meses anteriores se conecta, o la deja como una sección nueva aunque se llame igual que otra.
- **Dejar de usar una sección es no tenerla en los meses siguientes.** Por eso no se archiva: se quita de los meses en que ya no va, y crearla de nuevo con el mismo código la reconecta con su historia.
- **Algunos montos ya vienen incluidos en otro que se cuenta**, como las suscripciones que se cargan a una tarjeta cuyo pago ya se anota como egreso. Por eso una sección, de ingreso o de egreso por igual, puede no sumar al total: su subtotal se ve, pero no se cuenta dos veces. Lo mismo pasa con las compras en cuotas que vienen en el pago de la tarjeta: quien las anota registra el pago de la tarjeta ya descontadas, y el sistema no lo concilia.

## Los montos y la parte de cada uno

- **Un gasto compartido se anota por lo que cuesta, no por lo que le toca pagar a uno.** Por eso cada fila guarda el monto real y la parte de su dueño, en porcentaje o como monto fijo, para que funcionen repartos que no son mitad y mitad. La parte se define en la sección y cada fila puede cambiarla; sin indicar nada, la parte es el monto completo.
- **La parte de la otra persona no es un ingreso de quien anota el gasto**: la paga ella directamente. Por eso los subtotales y los totales del mes usan solo la parte propia.
- **Un monto puede ser negativo**, como una deuda que se va descontando. Por eso los montos de las filas y de sus ítems tienen signo.
- **Las dos partes de un gasto tienen que sumar el total, también con montos negativos.** Por eso la parte propia se redondea a peso hacia afuera del cero (2,5 pesos son 3 y −2,5 son −3), y la otra persona recibe el total menos esa parte.
- **La parte fija es un valor absoluto y no puede pasar del monto.** Por eso toma el signo del monto y se topa en él: una sección con una parte fija grande no rompe una fila chica, que simplemente cuenta completa, y un monto de cero tiene parte cero, sin error.
- **Un monto que se compone de varios debe poder explicarse.** Por eso una fila puede tener ítems de detalle, en un solo nivel, cada uno con su descripción, su monto con signo, su fecha y, si corresponde, la parte que se divide.
- **Con ítems, la parte propia de la fila es la suma de la parte de cada ítem.** Por eso la parte de la fila y la de su sección dejan de aplicar, y un ítem sin parte propia cuenta completo: cada compra del detalle se reparte (o no) según lo que realmente se compartió. Esa suma tiene el mismo tope que un monto: un cambio en los ítems que la deje fuera de rango se rechaza, aunque la suma de los montos quepa, porque la parte propia tiene que poder mostrarse exacta.
- **El monto de una fila con ítems lo dan sus ítems, no se escribe a mano.** Por eso editarlo directamente se rechaza y la suma se recalcula con cada ítem que se agrega, cambia o borra, aunque dos cambios lleguen a la vez. Al borrar el último ítem la fila conserva su monto, para no perder el total que ya explicaba, y vuelve a editarse a mano.
- **La fecha de un ítem no se limita al mes de su fila.** Por eso una compra de fin de mes puede quedar en la fila del mes siguiente, que es cuando se paga.
- **Una fila pagada recuerda cuándo se pagó.** Por eso al marcarla pagada se registra el momento, y al desmarcarla se borra; volver a marcar lo que ya estaba pagado no cambia esa fecha.

## El resumen del mes

- **El balance del mes es lo que entra menos lo que sale.** Los ingresos suman la parte propia de las secciones de ingreso que cuentan en el total, los egresos suman la parte propia de las secciones de egreso que cuentan en el total, y el balance es la diferencia. Los totales se calculan al consultar y no se guardan, para que nunca queden desfasados de sus filas.
- **Un total del resumen tiene que poder mostrarse exacto.** Por eso, si alguno de los totales o del balance quedaría fuera del rango de enteros que se representan sin perder precisión, el resumen se rechaza en vez de mostrar una cifra aproximada.
