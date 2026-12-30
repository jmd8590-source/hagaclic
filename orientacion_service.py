"""
HagaClic — Servicio de Orientación Inteligente para trámites administrativos en España.
Analiza consultas en lenguaje natural usando coincidencia léxica con límites de palabra
(evitando falsos positivos como 'tio' dentro de 'gestion') y genera guías prácticas
con plazos, tasas oficiales verificadas, pasos y enlaces a sedes electrónicas.
"""

from search_config import normalize_text, token_or_phrase_score


def normalize(text):
    return normalize_text(text)


# Base de conocimiento de competencias y procedimientos administrativos en España
KNOWLEDGE_DOMAINS = [
    {
        "id": "fallecimiento-herencia",
        "keywords": [
            "fallecido", "fallecida", "fallecimiento", "muerte", "defuncion", "herencia", "heredar",
            "testamento", "ultimas voluntades", "sucesiones", "tio", "tia", "padre", "madre",
            "abuelo", "abuela", "familiar fallecido", "entierro", "papeleo muerte", "herederos",
        ],
        "titulo": "Gestión de trámites tras un fallecimiento y herencia",
        "organismo": "Registro Civil, Ministerio de Justicia, Notaría y Hacienda Autonómica",
        "resumen": "Guía oficial para tramitar los documentos tras el fallecimiento de un familiar y gestionar la herencia conforme a la ley.",
        "coste": "Certificado de defunción gratuito. Tasa Últimas Voluntades / Seguros: 3,86 € c/u (modelo 790-006). Notaría e Impuesto de Sucesiones según valor y parentesco.",
        "plazo": "6 meses naturales desde el fallecimiento para liquidar el Impuesto de Sucesiones (prórroga de 6 meses si se pide en los primeros 5 meses).",
        "donde": "Registro Civil (defunción), Sede del Ministerio de Justicia (últimas voluntades), Notaría y Consejería de Hacienda autonómica.",
        "enlace_oficial": "https://sede.mjusticia.gob.es/",
        "enlace_texto": "Sede Ministerio de Justicia (Modelo 790 y Certificados)",
        "pasos": [
            {
                "numero": 1,
                "titulo": "Inscripción y Certificado Literal de Defunción",
                "descripcion": "El médico emite el certificado y la funeraria o familiares lo inscriben en el Registro Civil. Solicita varias copias literales gratuitas.",
            },
            {
                "numero": 2,
                "titulo": "Certificado de Últimas Voluntades y Seguros de Vida",
                "descripcion": "Transcurridos 15 días hábiles desde el fallecimiento, solicita ambos certificados en el Ministerio de Justicia (tasa modelo 790 código 006 de 3,86 € cada uno).",
            },
            {
                "numero": 3,
                "titulo": "Notaría: Copia del Testamento o Declaración de Herederos",
                "descripcion": "Con testamento: solicita copia autorizada al notario que lo custodia. Sin testamento: tramita Acta de Notoriedad de Declaración de Herederos abintestato.",
            },
            {
                "numero": 4,
                "titulo": "Inventario de bienes y Aceptación de Herencia",
                "descripcion": "Reúne saldos bancarios a fecha de fallecimiento, escrituras o notas simples y documentación de vehículos para otorgar escritura de adjudicación.",
            },
            {
                "numero": 5,
                "titulo": "Liquidación de Sucesiones (modelo 650) y Plusvalía",
                "descripcion": "Autoliquida el Impuesto de Sucesiones en tu Comunidad Autónoma en 6 meses y la plusvalía municipal (IIVTNU) si existen inmuebles urbanos.",
            },
        ],
        "documentos": [
            "Certificado Literal de Defunción del Registro Civil.",
            "Certificado de Actos de Última Voluntad (tasa modelo 790-006).",
            "Certificado de Contratos de Seguros con cobertura de fallecimiento (tasa 790-006).",
            "Copia autorizada del testamento o Acta Notarial de Declaración de Herederos.",
            "DNI/NIE del fallecido y de todos los herederos.",
            "Certificados bancarios de saldos a fecha de defunción.",
            "Escrituras o notas simples del Registro de la Propiedad.",
        ],
        "consejos": [
            "Si prevés retrasos al reunir documentación o localizar herederos, solicita prórroga por escrito dentro de los primeros 5 meses para evitar recargos.",
            "Aunque el banco bloquee las cuentas del fallecido, debe permitir atender gastos de entierro y suministros básicos domiciliados.",
        ],
    },
    {
        "id": "dgt-vehiculos",
        "keywords": [
            "coche", "moto", "vehiculo", "conducir", "carnet conducir", "matricular", "transferir",
            "transferencia coche", "multa", "multas", "puntos dgt", "itv", "baja coche",
            "permiso circulacion", "comprar coche usado", "vender coche", "duplicado carnet", "dgt",
        ],
        "titulo": "Trámites de Vehículos y Conductores en la DGT",
        "organismo": "Dirección General de Tráfico (DGT) / Ministerio del Interior",
        "resumen": "Guía para cambio de titularidad de vehículos, notificación de venta, duplicado del permiso y gestión de multas.",
        "coste": "Transferencia turismo/moto (Tasa 1.5): 55,70 € · Ciclomotor (Tasa 1.2): 27,85 € · Notificación de venta (Tasa 4.1) e informe: 8,67 € · Duplicado carnet: 20,81 €.",
        "plazo": "30 días naturales desde la firma del contrato de compraventa para solicitar la transferencia en la DGT.",
        "donde": "Sede Electrónica de la DGT (Cl@ve/Certificado) o Jefaturas Provinciales de Tráfico con cita previa.",
        "enlace_oficial": "https://sede.dgt.gob.es/",
        "enlace_texto": "Sede Electrónica de la DGT",
        "pasos": [
            {
                "numero": 1,
                "titulo": "Comprobar cargas con un Informe de Vehículo",
                "descripcion": "Solicita el informe oficial en sede.dgt.gob.es (8,67 €) para verificar que no existan embargos, precintos ni reserva de dominio.",
            },
            {
                "numero": 2,
                "titulo": "Contrato de compraventa y pago de ITP",
                "descripcion": "Firma el contrato por duplicado indicando fecha y hora exacta. Liquida el Impuesto de Transmisiones Patrimoniales (modelo 620/621) en tu Comunidad Autónoma.",
            },
            {
                "numero": 3,
                "titulo": "Tramitar el cambio de titularidad (Tasa 1.5)",
                "descripcion": "Accede a la Sede Electrónica de la DGT o pide cita en Jefatura, abona la Tasa 1.5 (55,70 €) y aporta contrato, código CET del ITP y DNI de ambas partes.",
            },
        ],
        "documentos": [
            "Contrato de compraventa firmado por comprador y vendedor (con hora de entrega).",
            "Permiso de circulación original y ficha técnica con ITV en vigor.",
            "Justificante de pago del ITP (código CET).",
            "DNI o NIE en vigor de ambas partes.",
        ],
        "consejos": [
            "Si vendes un vehículo y el comprador no cambia la titularidad en 30 días, presenta la notificación de venta (Tasa 4.1: 8,67 €) para evitar futuras multas.",
        ],
    },
    {
        "id": "hacienda-tributos",
        "keywords": [
            "hacienda", "aeat", "renta", "declaracion renta", "irpf", "borrador renta",
            "modelo 036", "modelo 037", "autonomo", "alta censal", "devolver hacienda",
            "certificado corriente hacienda", "multa hacienda", "requerimiento hacienda",
        ],
        "titulo": "Trámites y Gestiones en la Agencia Tributaria (Hacienda)",
        "organismo": "Agencia Estatal de Administración Tributaria (AEAT)",
        "resumen": "Cómo tramitar la Declaración de la Renta, revisar el borrador, pedir certificados o responder requerimientos fiscales.",
        "coste": "Gratuito.",
        "plazo": "Campaña de Renta: habitualmente de abril a junio. Requerimientos: 10 días hábiles para contestar.",
        "donde": "Sede Electrónica de la AEAT (Cl@ve, DNIe o certificado) o cita telefónica/presencial.",
        "enlace_oficial": "https://sede.agenciatributaria.gob.es/",
        "enlace_texto": "Sede Electrónica de la Agencia Tributaria",
        "pasos": [
            {
                "numero": 1,
                "titulo": "Identificarse en la Sede Electrónica",
                "descripcion": "Accede a Renta WEB o la sede de la AEAT mediante Cl@ve, certificado digital o número de referencia.",
            },
            {
                "numero": 2,
                "titulo": "Revisar datos fiscales y deducciones autonómicas",
                "descripcion": "Comprueba los datos precargados y añade deducciones por alquiler, hijos, familia numerosa o donaciones.",
            },
            {
                "numero": 3,
                "titulo": "Presentar y conservar el justificante CSV",
                "descripcion": "Envía la declaración y descarga el PDF con el Código Seguro de Verificación (CSV).",
            },
        ],
        "documentos": [
            "DNI/NIE y Cl@ve, certificado o número de referencia.",
            "Cuenta bancaria (IBAN) para ingreso o devolución.",
            "Certificados de retenciones, contratos de alquiler o datos de hipoteca.",
        ],
        "consejos": [
            "Responde siempre en plazo cualquier requerimiento de Hacienda para evitar sanciones y pérdida de deducciones.",
        ],
    },
    {
        "id": "seguridad-social-pensiones",
        "keywords": [
            "seguridad social", "inss", "jubilacion", "pension", "ingreso minimo vital", "imv",
            "baja medica", "incapacidad", "maternidad", "paternidad", "tarjeta sanitaria europea",
            "vida laboral", "pension no contributiva", "orfandad", "viudedad",
        ],
        "titulo": "Pensiones, Prestaciones y Vida Laboral en la Seguridad Social",
        "organismo": "Instituto Nacional de la Seguridad Social (INSS) / TGSS",
        "resumen": "Cómo solicitar jubilación, viudedad, Ingreso Mínimo Vital (IMV), bajas o tu informe de vida laboral.",
        "coste": "100% gratuito.",
        "plazo": "Jubilación: desde 3 meses antes hasta 3 meses después del cese. Vida laboral: inmediata en Import@ss.",
        "donde": "Portal Tu Seguridad Social, Import@ss o cita previa en un CAISS.",
        "enlace_oficial": "https://sede.seg-social.gob.es/",
        "enlace_texto": "Sede Electrónica de la Seguridad Social",
        "pasos": [
            {
                "numero": 1,
                "titulo": "Consultar cotizaciones o simular prestaciones",
                "descripcion": "Accede a Tu Seguridad Social para revisar años cotizados o calcular tu pensión estimada.",
            },
            {
                "numero": 2,
                "titulo": "Presentar la solicitud oficial",
                "descripcion": "Rellena el formulario online con Cl@ve o en la plataforma de envío de solicitudes sin certificado del INSS.",
            },
            {
                "numero": 3,
                "titulo": "Resolución y abono",
                "descripcion": "El INSS suele resolver entre 30 y 90 días según la prestación (hasta 6 meses para IMV).",
            },
        ],
        "documentos": [
            "DNI/NIE en vigor.",
            "Certificado de empresa o justificante de cese si procede.",
            "Libro de Familia o certificado de defunción (en viudedad u orfandad).",
            "IBAN bancario titularidad del solicitante.",
        ],
        "consejos": [
            "Descarga tu vida laboral gratis y al instante por SMS en el portal oficial Import@ss.",
        ],
    },
    {
        "id": "registro-civil-justicia",
        "keywords": [
            "registro civil", "justicia", "partida nacimiento", "certificado nacimiento",
            "certificado matrimonio", "casarse", "boda civil", "pareja hecho", "divorcio",
            "antecedentes penales", "apostilla", "nacionalidad", "fe de vida",
        ],
        "titulo": "Trámites en el Registro Civil y Ministerio de Justicia",
        "organismo": "Ministerio de la Presidencia, Justicia y Relaciones con las Cortes / Registros Civiles",
        "resumen": "Solicitud de certificados de nacimiento, matrimonio, antecedentes penales o expedientes matrimoniales.",
        "coste": "Certificados del Registro Civil gratuitos. Antecedentes penales: tasa 3,86 € (modelo 790-006).",
        "plazo": "Instantáneo con certificado digital en la sede; por correo o presencial suele tardar entre 5 y 15 días.",
        "donde": "Sede Electrónica del Ministerio de Justicia o Registro Civil de tu municipio.",
        "enlace_oficial": "https://sede.mjusticia.gob.es/",
        "enlace_texto": "Sede Electrónica del Ministerio de Justicia",
        "pasos": [
            {
                "numero": 1,
                "titulo": "Elegir canal electrónico o presencial",
                "descripcion": "Con Cl@ve o certificado digital, la mayoría de certificados se emiten firmados electrónicamente al momento.",
            },
            {
                "numero": 2,
                "titulo": "Aportar datos registrales",
                "descripcion": "Incluye fecha del hecho, municipio y, si los conoces, tomo y página del registro.",
            },
        ],
        "documentos": [
            "DNI/NIE del solicitante.",
            "Datos completos de la persona inscrita y fecha aproximada del hecho.",
        ],
        "consejos": [
            "Para la mayoría de trámites administrativos los certificados tienen una validez habitual de 3 meses.",
        ],
    },
    {
        "id": "educacion-becas",
        "keywords": [
            "beca", "becas mec", "beca estudios", "universidad", "homologacion titulo",
            "convalidacion", "matricula", "colegio", "instituto", "formacion profesional",
            "titulo bachiller", "bachillerato",
        ],
        "titulo": "Becas y Trámites Educativos",
        "organismo": "Ministerio de Educación, Formación Profesional y Deportes",
        "resumen": "Convocatorias de becas generales del Estado (MEC) para estudios postobligatorios, universidad y homologaciones.",
        "coste": "Gratuito para la solicitud de becas.",
        "plazo": "Convocatoria anticipada habitual entre marzo y mayo para el curso siguiente.",
        "donde": "Portal oficial de Becas del Ministerio de Educación.",
        "enlace_oficial": "https://www.becaseducacion.gob.es/",
        "enlace_texto": "Portal Oficial de Becas (becaseducacion.gob.es)",
        "pasos": [
            {
                "numero": 1,
                "titulo": "Registrarte o acceder con Cl@ve",
                "descripcion": "Entra en becaseducacion.gob.es dentro del plazo oficial de convocatoria.",
            },
            {
                "numero": 2,
                "titulo": "Completar datos académicos y unidad familiar",
                "descripcion": "Indica estudios previstos y autoriza el cruce fiscal con la Agencia Tributaria.",
            },
        ],
        "documentos": [
            "DNI/NIE de todos los miembros computables de la familia.",
            "IBAN donde el estudiante sea titular o cotitular.",
        ],
        "consejos": [
            "Solicita la beca en primavera aunque aún no tengas definitiva la carrera o centro: podrás actualizar los datos en septiembre.",
        ],
    },
    {
        "id": "ayuntamiento-local",
        "keywords": [
            "vado", "basura", "basuras", "ibi", "plusvalia municipal", "licencia obras",
            "obra menor", "ruido", "censo animales", "ocupacion via", "terraza",
            "declaracion responsable obra", "tasa municipal",
        ],
        "titulo": "Gestiones y Licencias en tu Ayuntamiento",
        "organismo": "Ayuntamiento de tu municipio / Administración Local",
        "resumen": "Trámites municipales: vados, licencias de obra menor, quejas por ruido, tasas o bonificaciones del IBI.",
        "coste": "Depende de las ordenanzas fiscales de cada ayuntamiento.",
        "plazo": "Variable según ordenanza municipal (plazo general supletorio de 3 meses, Ley 39/2015).",
        "donde": "Oficina de Atención Ciudadana (OAC) o Registro Electrónico Común (REC).",
        "enlace_oficial": "https://rec.redsara.es",
        "enlace_texto": "Registro Electrónico General (redsara.es)",
        "pasos": [
            {
                "numero": 1,
                "titulo": "Localizar el trámite en tu sede municipal",
                "descripcion": "Consulta la sede de tu ayuntamiento o utiliza el Registro Electrónico Común (rec.redsara.es).",
            },
            {
                "numero": 2,
                "titulo": "Presentar Instancia General o declaración responsable",
                "descripcion": "Genera la Instancia Oficial en HagaClic con tus datos y adjunta la documentación requerida.",
            },
        ],
        "documentos": [
            "DNI/NIE en vigor.",
            "Instancia o formulario municipal firmado.",
            "Plano o presupuesto (en caso de obras o vado).",
        ],
        "consejos": [
            "Todo escrito registrado en rec.redsara.es tiene plena validez legal y fecha fehaciente ante cualquier ayuntamiento de España.",
        ],
    },
]


def find_guidance_for_query(raw_query):
    """
    Identifica el dominio administrativo más relevante para la consulta del ciudadano.
    Si no encaja con ninguno específico, devuelve una guía de Instancia General (Ley 39/2015).
    """
    if not raw_query or not isinstance(raw_query, str):
        return None
    cleaned = raw_query.strip()
    if len(cleaned) < 3:
        return None

    norm_q = normalize_text(cleaned)
    tokens = set(t for t in norm_q.split() if len(t) > 1)

    best_domain = None
    best_score = 0

    for domain in KNOWLEDGE_DOMAINS:
        score = token_or_phrase_score(norm_q, tokens, domain["keywords"])
        if score > best_score:
            best_score = score
            best_domain = domain

    if best_domain and best_score >= 22:
        return {
            "encontrado_en_catalogo": False,
            "es_orientacion_oficial": True,
            "score_orientacion": best_score,
            "tipo": best_domain["id"],
            "titulo": best_domain["titulo"],
            "organismo": best_domain["organismo"],
            "resumen": best_domain["resumen"],
            "coste": best_domain["coste"],
            "plazo": best_domain["plazo"],
            "donde": best_domain["donde"],
            "enlace_oficial": best_domain["enlace_oficial"],
            "enlace_texto": best_domain["enlace_texto"],
            "pasos": best_domain["pasos"],
            "documentos": best_domain["documentos"],
            "consejos": best_domain["consejos"],
            "consulta_original": cleaned,
        }

    return {
        "encontrado_en_catalogo": False,
        "es_orientacion_oficial": True,
        "score_orientacion": 0,
        "tipo": "instancia-general-ciudadana",
        "titulo": f"Orientación Oficial para: {cleaned.capitalize()}",
        "organismo": "Registro Electrónico General (redsara.es) / Punto de Acceso General",
        "resumen": f"Cómo canalizar tu solicitud sobre «{cleaned}» ante el organismo competente del Estado, Comunidad Autónoma o Ayuntamiento.",
        "coste": "Presentar una instancia general ante la Administración es 100% gratuito.",
        "plazo": "Plazo máximo general de 3 meses para resolver y notificar (art. 21 Ley 39/2015).",
        "donde": "Registro Electrónico General (REC) con Cl@ve/certificado o presencialmente por ventanilla única.",
        "enlace_oficial": "https://rec.redsara.es",
        "enlace_texto": "Registro Electrónico General (redsara.es)",
        "pasos": [
            {
                "numero": 1,
                "titulo": "Identificar el organismo competente",
                "descripcion": "Determina si corresponde a tu Ayuntamiento, Comunidad Autónoma o Administración General del Estado (administracion.gob.es).",
            },
            {
                "numero": 2,
                "titulo": "Generar tu Instancia Oficial en PDF",
                "descripcion": "Usa el generador de HagaClic para redactar el escrito formal EXPONE / SOLICITA al amparo del artículo 66 de la Ley 39/2015.",
            },
            {
                "numero": 3,
                "titulo": "Presentar con acuse de recibo",
                "descripcion": "Envíala por rec.redsara.es o llévala por duplicado a registro para obtener copia sellada con fecha y número de entrada.",
            },
            {
                "numero": 4,
                "titulo": "Vigilar el plazo en «Mis Trámites»",
                "descripcion": "Guarda la gestión para seguir los días restantes hasta el vencimiento del plazo de resolución.",
            },
        ],
        "documentos": [
            "DNI, NIE o pasaporte en vigor.",
            "Instancia General oficial generada en HagaClic con fecha y firma.",
            "Documentos justificativos que respalden tu petición.",
        ],
        "consejos": [
            "Por ventanilla única (art. 16 Ley 39/2015), puedes presentar escritos para cualquier administración desde tu ayuntamiento o rec.redsara.es.",
            "Conserva siempre el justificante de registro con fecha, hora y CSV o sello oficial.",
        ],
        "consulta_original": cleaned,
    }
