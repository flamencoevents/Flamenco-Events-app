# Cierre de eventos · piloto integrado

La fuente operativa futura es la gestión de FlamencoEvents.net → Acceso a clientes. Proyex31 administra casa y registra el avance del montaje; no se añade allí ninguna copia operativa.

- Administración, Comercial y RR. HH. abren el mismo evento ficticio desde sus respectivas secciones. El estado comercial, el contractual y el de cada vencimiento son distintos.
- Administración revisa ingresos ficticios, concilia/deshace y compara margen previsto con costes registrados. Comercial recibe estado de pago, no el extracto ni el margen. RR. HH. recibe orden de trabajo, funciones y conflictos, no importes.
- Esta rama no lee eventos, bancos ni facturas reales; solo lee el rol autenticado. Los datos son sintéticos y se reinician al recargar. No se envían mensajes ni se registra contabilidad.
- Para la fase real: enlazar por ID canónico y revisión aceptada; usar vencimientos persistentes y una cola privada de conciliación con revisión humana y restricciones de asignación. Conectar RR. HH. con el directorio y las asignaciones existentes y limitar los campos desde el servidor, no únicamente en pantalla. Comparar importes sin IVA repercutido, asociar costes confirmados y separar margen, caja y fiscalidad. Antes de activar, probar con identidades distintas, lotes duplicados, anticipos/saldos y deshacer con trazabilidad.
- Pruebas del modelo: `node --test tests/event-closeout.test.cjs`.

## Consulta de registros existentes

El piloto abre por defecto una consulta interna de solo lectura y mantiene separado el ejercicio ficticio. La consulta reusa las reglas de acceso de la aplicación sin crear políticas, excepciones, usuarios ni copias. Muestra dos orígenes claramente etiquetados: eventos operativos del portal sin el indicador de prueba, y registros del catálogo de Cuentas (año + fila). No empareja por cliente o fecha ni convierte un enlace a contrato en evidencia de firma. Con eventos operativos y catálogo, no deduplica ni contabiliza registros de ambos orígenes como ventas. RR. HH. consulta asignaciones únicamente por la clave exacta de cada origen; no expone cachés ni contactos en esta vista. Comercial no solicita importes para los vencimientos. No se conectan ING ni márgenes reales, ni se alteran datos. Pendientes: verificación con sesión real, vinculación operativa explícita de los históricos, y una fase de conciliación auditada.
