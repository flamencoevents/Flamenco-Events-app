# Confirmar presupuesto: integración por fases

Estado: borrador de integración, sin activación. La página actual todavía guarda borradores.
El botón no adopta ni envía registros anteriores. El destinatario es solo el grupo interno
configurado y verificado, nunca un cliente ni un grupo que indique el navegador.

1. Un clic del usuario abre la revisión, y el servidor registra la procedencia de un alta nueva.
   El servidor consulta el cálculo autorizado y devuelve céntimos más un justificante de
   revisión de cinco minutos. No se usa un precio orientativo del navegador para emitir.
2. La confirmación explícita de ese importe y de la copia interna consume un único permiso de
   emisión. El POST firmado no se reintenta tras timeout ni respuesta no verificable.
   La consulta de estado no genera, no cambia de fase y no reenvía.
3. En el adaptador de Apps Script se verifican cantidad, formato, plantilla, precio y cuenta
   de Canva. El PDF se exporta una vez, se escribe en la carpeta privada y se comprueba su
   procedencia e identidad. Una copia interna no equivale a que el cliente lo haya recibido.
4. Antes de enviar la copia al grupo, Comercial necesita un registro verificable del PDF y
   su fecha real de creación de Drive. Registrar como Pendiente de envío y conservar sent_at
   vacío; no aprobar la adaptación de la migración #30 con una fecha ficticia.
   Resolver con un adaptador firmado de registro previo a la copia, o con una segunda fase
   firmada que pruebe que el registro ya se guardó; nunca confiar en el navegador para esto.
5. Apps Script registra una única reclamación de envío duradera con la carpeta y el chat
   fijados. Resultado ambiguo queda En revisión; no se repite el envío al hacer otro clic
   ni se confunde aceptación del proveedor con entrega. Preparar una prueba real controlada
   sin destinatario externo y comprobar Drive y el grupo antes de habilitar para el equipo.

## Bloqueos de activación

- El esquema de revisión de Apps Script debe calcular y firmar el importe exacto que acaba
  en la plantilla. El de dos servicios con avión necesita resolver el desglose de billetes,
  equipaje, traslados y alquiler; la cifra estimada por sí sola no acredita esos gastos.
  Los presupuestos de tres servicios y las alternativas requieren su propio mapeo validado.
- Las banderas vigentes de Apps Script y Supabase están en modo de prueba. No cambiarlas en
  bloque. Cualquier ensayo con copia real requiere un permiso privado y acotado a la solicitud,
  actor, revisión, importe y destinatario ya autorizados; no cambiar el alcance legado.
- Falta cablear y comprobar los tres adaptadores del proveedor en el despliegue actual.
  No se presenta la conexión como publicada mientras el flujo integrado real no se verifique.
