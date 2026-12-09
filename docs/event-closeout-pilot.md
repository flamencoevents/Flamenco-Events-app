# Cierre de eventos · piloto integrado

La fuente operativa futura es la gestión de FlamencoEvents.net → Acceso a clientes. Proyex31 administra casa y registra el avance del montaje; no se añade allí ninguna copia operativa.

- Administración, Comercial y RR. HH. abren el mismo evento ficticio desde sus respectivas secciones. El estado comercial, el contractual y el de cada vencimiento son distintos.
- Administración revisa ingresos ficticios, concilia/deshace y compara margen previsto con costes registrados. Comercial recibe estado de pago, no el extracto ni el margen. RR. HH. recibe orden de trabajo, funciones y conflictos, no importes.
- Esta rama no lee eventos, bancos ni facturas reales; solo lee el rol autenticado. Los datos son sintéticos y se reinician al recargar. No se envían mensajes ni se registra contabilidad.
- Para la fase real: enlazar por ID canónico y revisión aceptada; usar vencimientos persistentes y una cola privada de conciliación con revisión humana y restricciones de asignación. Conectar RR. HH. con el directorio y las asignaciones existentes y limitar los campos desde el servidor, no únicamente en pantalla. Comparar importes sin IVA repercutido, asociar costes confirmados y separar margen, caja y fiscalidad. Antes de activar, probar con identidades distintas, lotes duplicados, anticipos/saldos y deshacer con trazabilidad.
- Pruebas del modelo: `node --test tests/event-closeout.test.cjs`.
