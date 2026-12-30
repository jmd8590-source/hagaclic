# HagaClic — Asistente de Trámites Administrativos para España

**HagaClic** es una aplicación web ciudadana, accesible y libre de publicidad que convierte problemas cotidianos en lenguaje natural (*"tengo que renovar el DNI"*, *"quiero darme de baja de la luz"*, *"el casero no me devuelve la fianza"*, *"transferir un coche usado"*) en guías paso a paso, checklist interactivo de documentos, calculadora de plazos y tasas, asistente conversacional y generador de escritos formales en PDF A4.

Funciona al **100%** tanto con servidor local **Python / Flask** como en despliegue **estático puro** (Cloudflare Pages, GitHub Pages o apertura directa de `index.html`).

---

## Qué incluye

1. **Catálogo de 12 Trámites Oficiales Verificados (Diciembre 2026)**
   - Renovar el DNI (`citapreviadnie.es`, tasa 12,00 € y aviso sobre tarifa del 060).
   - Darse de baja de luz, gas, fibra o telefonía (RD 899/2009 y TRLGDCU art. 68).
   - Reclamar la fianza de alquiler al casero (Art. 36.4 LAU).
   - Reclamar una compra defectuosa ante Consumo (garantía 3 años, presunción 2 años).
   - Empadronarse en el municipio (Ley 7/1985, gratuito).
   - Cita previa en Extranjería NIE / TIE (`icpplus`, tasas modelo 790-012 actualizadas).
   - Solicitar prestación por desempleo o subsidio SEPE (15 días hábiles, RDL 2/2024).
   - Cancelar cuota de gimnasio o suscripción deportiva (TRLGDCU arts. 62 y 86).
   - Transferencia de vehículo de segunda mano DGT (Tasa 1.5: 55,70 € · Tasa 4.1: 8,67 €).
   - Trámites tras un fallecimiento y gestión de herencia (790-006, 6 meses ISD).
   - Declaración de la Renta IRPF / Renta WEB (umbrales 22.000 € / 15.876 €).
   - Descargar el Informe de Vida Laboral al instante (`Import@ss` vía SMS).

2. **Asistente Conversacional Universal (Flask + Offline)**
   - Base de conocimiento ampliada de más de 18 trámites (IMV, jubilación, permiso de nacimiento/cuidado, discapacidad, dependencia, autónomos, arraigo, nacionalidad, bono social, becas MEC, obras menores, silencio administrativo, etc.).
   - Conector opcional a Gemini (`GEMINI_API_KEY` mediante cabecera `x-goog-api-key` y `system_instruction` separada; modelo configurable con `GEMINI_MODEL`, por defecto `gemini-2.5-flash`).

3. **Generador de Cartas Oficiales en PDF A4 con Vista Previa en Vivo**
   - 4 plantillas legales: baja de suministro, requerimiento de fianza (LAU), reclamación de consumo e Instancia General Administrativa (art. 66 Ley 39/2015).
   - **Perfil privado «Mis Datos»** opcional en `localStorage` (guardar, rellenar y borrar con confirmación) para no reescribir tu identidad en cada carta.
   - **Firma manuscrita** (ratón o dedo en móvil) incrustada directamente en la vista previa A4 y en el PDF generado tanto en servidor (ReportLab + Pillow con validación estricta de MIME, bytes mágicos y dimensiones) como en cliente (`pdf_client.js`, JPEG `/DCTDecode`).
   - Vista previa instantánea en papel A4 y validación real de letra de DNI/NIE y formato CIF.
   - **Doble motor**: ReportLab endurecido en servidor Flask y generador PDF 1.4 puro en navegador para despliegues estáticos.

4. **Mis Trámites (Local y Privado)**
   - Seguimiento visual de pasos, porcentaje, notas editables, semáforo de vencimiento, exportación JSON y descarga de recordatorios `.ics`.

5. **Selector de Comunidad Autónoma (17 CC.AA. + Ceuta y Melilla) y Calculadora**
   - Selector superior sincronizado con la calculadora y las fichas: descuenta automáticamente **festivos nacionales, Viernes Santo, Jueves Santo, Lunes de Pascua y festivos autonómicos habituales** (mostrando cada festivo descontado).
   - Enlaces directos al servicio de empleo autonómico (**DARDE**: SAE, LABORA, SOC, Lanbide, INAEM, SEF, etc.), sede autonómica y tipo general orientativo de **ITP en vehículos usados (2026)** y Sucesiones.
   - Exportación de recordatorios `.ics` RFC 5545.

6. **Compartir con Código QR Real**
   - Diálogo nativo `<dialog>` con código QR ISO/IEC 18004 escaneable generado sin dependencias externas, enlace profundo `?tramite=<id>`, Web Share API, WhatsApp, correo e impresión limpia.

7. **Diseño Editorial Civic Press y Accesibilidad**
   - Tipografía de alto contraste (`Fraunces` + `Plus Jakarta Sans` + `IBM Plex Mono`).
   - Tema claro (*papel alabastro*), tema oscuro (*tinta y latón*) respetando `color-scheme`, **Letra Grande** y **Alto Contraste AAA**.
   - Atajos de teclado (`/` o `Ctrl+K` para buscar, `Esc` para cerrar paneles y diálogos), respeto a `prefers-reduced-motion`.

---

## Medidas de Seguridad

- **CSP estricta**: nonce criptográfico por petición en Flask (`script-src 'nonce-...' 'strict-dynamic'`) y hashes SHA-256 generados automáticamente en `_headers` para Cloudflare Pages.
- **Cabeceras HTTP**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `COOP`, `CORP` y `HSTS` en HTTPS.
- **Cero XSS / inyección**: sin `eval()`, sin manejadores inline, escapado HTML estricto en cliente, `xml.sax.saxutils.escape()` y limpieza WinAnsi en ReportLab, escapado seguro al incrustar JSON en `<script>`.
- **API endurecida**: `MAX_CONTENT_LENGTH` de 1 MB, comprobación `Sec-Fetch-Site` en `POST`, validación estricta de tipos/longitudes/allowlists, limitador de tasa en memoria y respuestas de error sin trazas internas.
- **Servidor seguro por defecto**: `127.0.0.1` y `debug=False` (ajustables con `HOST`, `PORT` y `FLASK_DEBUG`).

---

## Arranque y Pruebas

### Servidor local (Windows)
Haz doble clic en **`run.bat`** o ejecuta:
```bash
pip install -r requirements.txt
python app.py
```

### Generar paquete estático (`index.html` + `_headers`)
```bash
python build_static.py
```

### Ejecutar pruebas
```bash
python test_search.py
python -m unittest discover -s tests -v
```

---

## Aviso Legal

> HagaClic es una herramienta de orientación ciudadana no vinculante. No constituye asesoramiento jurídico profesional ni representa a ninguna Administración Pública. Confirma siempre tasas, plazos y requisitos en las sedes oficiales (`sede.gob.es`, `boe.es`).
