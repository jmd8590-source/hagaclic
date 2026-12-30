"""
HagaClic — Generador seguro de cartas y escritos legales en PDF (ReportLab).

Medidas de seguridad aplicadas:
- Escapado XML estricto (xml.sax.saxutils.escape) en TODOS los datos del usuario
  para impedir inyección de etiquetas ReportLab (<a href=...>, <img src=...>, etc.)
  y evitar errores de parseo con caracteres como '<', '>' o '&'.
- Limpieza de caracteres de control y glifos fuera de Latin-1/WinAnsi (emojis)
  para evitar cuadros negros o corrupción en Helvetica.
- Límites máximos de longitud por campo.
"""

import base64
import io
import re
from datetime import datetime
from xml.sax.saxutils import escape as xml_escape

from PIL import Image as PILImage
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import cm
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    KeepTogether,
    HRFlowable,
    Image as RLImage,
)

from search_config import ALLOWED_TEMPLATES

# Paleta Editorial Civic Press para PDFs
INK = colors.HexColor('#13222E')
INK_SOFT = colors.HexColor('#3A4652')
MUTED = colors.HexColor('#5B656F')
ACCENT = colors.HexColor('#C44225')
PAPER = colors.HexColor('#F6F2EA')
PAPER_BORDER = colors.HexColor('#D8D0C0')

# Límites máximos por campo para prevenir abusos / desbordamientos
FIELD_LIMITS = {
    'solicitante_nombre': 140,
    'solicitante_nif': 30,
    'solicitante_direccion': 240,
    'solicitante_telefono': 40,
    'solicitante_email': 120,
    'destinatario_nombre': 160,
    'destinatario_cif': 30,
    'destinatario_direccion': 240,
    'referencia_contrato': 200,
    'fecha_hecho': 80,
    'cuantia': 40,
    'explicacion_hechos': 4000,
    'ciudad_firma': 80,
    'fecha_carta': 40,
}

# Caracteres adicionales permitidos en WinAnsiEncoding fuera de Latin-1
_WINANSI_EXTRA = {
    '\u20ac',  # €
    '\u2013',  # –
    '\u2014',  # —
    '\u2018', '\u2019',  # ‘ ’
    '\u201c', '\u201d',  # “ ”
    '\u2022',  # •
    '\u2026',  # …
    '\u2030',  # ‰
}


def sanitize_pdf_text(value, field_name=None, preserve_newlines=False):
    """Normaliza, trunca y limpia un texto para uso seguro en ReportLab."""
    if value is None:
        return ''
    if not isinstance(value, str):
        value = str(value)

    max_len = FIELD_LIMITS.get(field_name, 500)
    value = value.strip()
    if len(value) > max_len:
        value = value[:max_len]

    # Eliminar caracteres de control salvo saltos de línea si se permiten
    cleaned_chars = []
    for ch in value:
        code = ord(ch)
        if ch in ('\n', '\r') and preserve_newlines:
            cleaned_chars.append('\n')
        elif ch == '\t':
            cleaned_chars.append(' ')
        elif code < 32 or code == 127:
            continue
        elif code <= 255 or ch in _WINANSI_EXTRA:
            cleaned_chars.append(ch)
        # Se descartan emojis y símbolos no soportados por Helvetica WinAnsi
    text = ''.join(cleaned_chars)
    if preserve_newlines:
        text = re.sub(r'\n{3,}', '\n\n', text)
    else:
        text = re.sub(r'\s+', ' ', text)
    return text.strip()


_SIGNATURE_DATA_URL_RE = re.compile(r'^data:image/(png|jpeg);base64,([A-Za-z0-9+/=]+)$')
MAX_SIGNATURE_BYTES = 80 * 1024
MAX_SIGNATURE_B64_LEN = 120_000


def parse_safe_signature(data_url):
    """
    Valida y decodifica una firma manuscrita enviada como data URL PNG/JPEG.
    - Rechaza SVG, HTML, URLs remotas y cualquier otro MIME.
    - Comprueba bytes mágicos, tamaño máximo (80 KB) y dimensiones (<= 1600×800).
    - Re-codifica en memoria como JPEG RGB limpio sobre fondo blanco (sin archivos en disco).
    Devuelve BytesIO listo para ReportLab Image, o None si no se aportó firma.
    Lanza ValueError si se envía una firma no válida o potencialmente maliciosa.
    """
    if not data_url:
        return None
    if not isinstance(data_url, str):
        raise ValueError('Formato de firma no válido.')
    data_url = data_url.strip()
    if not data_url:
        return None
    if len(data_url) > MAX_SIGNATURE_B64_LEN:
        raise ValueError('La imagen de la firma supera el tamaño permitido.')

    match = _SIGNATURE_DATA_URL_RE.match(data_url)
    if not match:
        raise ValueError('La firma debe ser una imagen PNG o JPEG válida.')

    fmt, b64_payload = match.group(1), match.group(2)
    try:
        raw = base64.b64decode(b64_payload, validate=True)
    except Exception as exc:
        raise ValueError('La codificación de la firma es inválida.') from exc

    if not raw or len(raw) > MAX_SIGNATURE_BYTES:
        raise ValueError('La imagen de la firma supera el límite de 80 KB.')

    if fmt == 'png' and not raw.startswith(b'\x89PNG\r\n\x1a\n'):
        raise ValueError('Cabecera PNG de firma inválida.')
    if fmt == 'jpeg' and not raw.startswith(b'\xff\xd8\xff'):
        raise ValueError('Cabecera JPEG de firma inválida.')

    try:
        with PILImage.open(io.BytesIO(raw)) as img:
            w, h = img.size
            if w < 10 or h < 10 or w > 1600 or h > 800:
                raise ValueError('Dimensiones de firma fuera de rango.')
            if img.mode in ('RGBA', 'LA') or (img.mode == 'P' and 'transparency' in img.info):
                bg = PILImage.new('RGB', img.size, (255, 255, 255))
                alpha = img.convert('RGBA')
                bg.paste(alpha, mask=alpha.split()[-1])
                clean_img = bg
            else:
                clean_img = img.convert('RGB')
            out = io.BytesIO()
            clean_img.save(out, format='JPEG', quality=88)
            out.seek(0)
            return out
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError('No se pudo procesar la imagen de la firma.') from exc


def escape_para(value, field_name=None, preserve_newlines=False):
    """Escapa texto para uso seguro dentro de Paragraph() de ReportLab."""
    clean = sanitize_pdf_text(value, field_name=field_name, preserve_newlines=preserve_newlines)
    escaped = xml_escape(clean, {'"': '&quot;', "'": '&#39;'})
    if preserve_newlines:
        escaped = escaped.replace('\n', '<br/>')
    return escaped


def _draw_page_chrome(canvas, doc):
    """Dibuja la cabecera discreta y el pie con paginación en cada página A4."""
    canvas.saveState()
    page_w, page_h = A4

    # Filete superior terracota minimalista
    canvas.setFillColor(ACCENT)
    canvas.rect(0, page_h - 0.35 * cm, page_w, 0.35 * cm, stroke=0, fill=1)

    # Pie editorial discreto
    canvas.setStrokeColor(PAPER_BORDER)
    canvas.setLineWidth(0.5)
    canvas.line(2.2 * cm, 1.55 * cm, page_w - 2.2 * cm, 1.55 * cm)

    canvas.setFont('Helvetica', 7.5)
    canvas.setFillColor(MUTED)
    canvas.drawString(
        2.2 * cm,
        1.1 * cm,
        'HagaClic · Escrito ciudadano generado conforme a la normativa española vigente',
    )
    canvas.drawRightString(
        page_w - 2.2 * cm,
        1.1 * cm,
        f'Página {doc.page}',
    )
    canvas.restoreState()


def build_pdf_buffer(template_type, data):
    """Genera una carta formal en PDF A4 usando ReportLab de forma segura."""
    if template_type not in ALLOWED_TEMPLATES:
        template_type = 'reclamacion_empresa'
    if not isinstance(data, dict):
        raise ValueError('Datos inválidos para generar el PDF')

    # Escapar todos los campos antes de cualquier concatenación XML
    sol_nombre = escape_para(data.get('solicitante_nombre') or 'N/D', 'solicitante_nombre')
    sol_nif = escape_para(data.get('solicitante_nif') or 'N/D', 'solicitante_nif')
    sol_dir = escape_para(data.get('solicitante_direccion') or 'N/D', 'solicitante_direccion')
    sol_tel = escape_para(data.get('solicitante_telefono') or 'N/D', 'solicitante_telefono')
    sol_email = escape_para(data.get('solicitante_email') or 'N/D', 'solicitante_email')

    des_nombre = escape_para(data.get('destinatario_nombre') or 'N/D', 'destinatario_nombre')
    des_cif = escape_para(data.get('destinatario_cif'), 'destinatario_cif')
    des_dir = escape_para(
        data.get('destinatario_direccion') or 'Servicio de Atención al Cliente',
        'destinatario_direccion',
    )

    ref_contrato = escape_para(data.get('referencia_contrato'), 'referencia_contrato')
    fecha_hecho = escape_para(data.get('fecha_hecho'), 'fecha_hecho')
    cuantia = escape_para(data.get('cuantia'), 'cuantia')
    explicacion = escape_para(data.get('explicacion_hechos'), 'explicacion_hechos', preserve_newlines=True)
    ciudad = escape_para(data.get('ciudad_firma') or 'España', 'ciudad_firma')
    fecha_hoy = escape_para(
        data.get('fecha_carta') or datetime.now().strftime('%d/%m/%Y'),
        'fecha_carta',
    )

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=2.2 * cm,
        rightMargin=2.2 * cm,
        topMargin=2.2 * cm,
        bottomMargin=2.2 * cm,
        title=f'Carta Oficial HagaClic — {template_type}',
        author='HagaClic España',
    )

    styles = getSampleStyleSheet()

    kicker_style = ParagraphStyle(
        'DocKicker',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8,
        leading=11,
        textColor=ACCENT,
        spaceAfter=4,
    )
    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Heading1'],
        fontName='Helvetica-Bold',
        fontSize=14.5,
        leading=18.5,
        textColor=INK,
        alignment=0,
        spaceAfter=6,
    )
    asunto_style = ParagraphStyle(
        'DocAsunto',
        parent=styles['Heading2'],
        fontName='Helvetica-Bold',
        fontSize=9.8,
        leading=14,
        textColor=INK,
        backColor=PAPER,
        borderColor=ACCENT,
        borderWidth=0.75,
        borderPadding=8,
        spaceAfter=12,
    )
    body_style = ParagraphStyle(
        'DocBody',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9.8,
        leading=14.5,
        textColor=colors.HexColor('#1F2933'),
        alignment=4,  # Justificado
        spaceAfter=8.5,
    )
    bold_body_style = ParagraphStyle(
        'DocBodyBold',
        parent=body_style,
        fontName='Helvetica-Bold',
        textColor=INK,
        alignment=0,
        spaceBefore=5,
        spaceAfter=5,
    )
    party_style = ParagraphStyle(
        'PartyText',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8.7,
        leading=12.8,
        textColor=INK_SOFT,
    )
    party_header_style = ParagraphStyle(
        'PartyHeader',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8.5,
        leading=12,
        textColor=ACCENT,
        spaceAfter=3,
    )
    legal_cite_style = ParagraphStyle(
        'LegalCite',
        parent=styles['Normal'],
        fontName='Helvetica-Oblique',
        fontSize=9,
        leading=13.2,
        textColor=INK_SOFT,
        leftIndent=12,
        borderPadding=4,
        spaceAfter=8,
    )

    story = []

    if template_type == 'baja_suministro':
        kicker = 'ESCRITO EXTRAJUDICIAL · RD 899/2009 Y TRLGDCU ART. 68'
        doc_title = 'COMUNICACIÓN FORMAL DE RESOLUCIÓN CONTRACTUAL Y BAJA DE SERVICIO'
        asunto_text = 'ASUNTO: Solicitud fehaciente de baja definitiva de servicio / suministro y cese de facturación.'
        if ref_contrato:
            asunto_text += f' Contrato/Ref.: {ref_contrato}'
    elif template_type == 'reclamar_fianza':
        kicker = 'REQUERIMIENTO LEGAL · ARTÍCULO 36.4 DE LA LAU'
        doc_title = 'REQUERIMIENTO FEHACIENTE DE DEVOLUCIÓN DE FIANZA DE ARRENDAMIENTO'
        asunto_text = 'ASUNTO: Reclamación extrajudicial previa de devolución de fianza legal (Art. 36.4 LAU).'
        if ref_contrato:
            asunto_text += f' Inmueble: {ref_contrato}'
    elif template_type == 'instancia_general':
        kicker = 'ESCRITO ADMINISTRATIVO · ARTÍCULO 66 LEY 39/2015'
        doc_title = 'SOLICITUD / INSTANCIA GENERAL ADMINISTRATIVA'
        asunto_text = 'ASUNTO: Solicitud formulada al amparo del artículo 66 de la Ley 39/2015 (LPAC).'
        if ref_contrato:
            asunto_text += f' Asunto/Ref.: {ref_contrato}'
    else:
        kicker = 'RECLAMACIÓN DE CONSUMO · RDL 1/2007 (TRLGDCU)'
        doc_title = 'RECLAMACIÓN FORMAL PREVIA EN MATERIA DE CONSUMO'
        asunto_text = 'ASUNTO: Reclamación previa formal y solicitud de subsanación / resolución contractual.'
        if ref_contrato:
            asunto_text += f' Ref./Pedido: {ref_contrato}'

    story.append(Paragraph(kicker, kicker_style))
    story.append(Paragraph(doc_title, title_style))
    story.append(HRFlowable(width='100%', thickness=1.5, color=INK, spaceBefore=2, spaceAfter=13))

    remitente_rows = [
        Paragraph('DE · REMITENTE / PARTE INTERESADA', party_header_style),
        Paragraph(f'<b>Nombre:</b> {sol_nombre}', party_style),
        Paragraph(f'<b>DNI/NIE/Pasaporte:</b> {sol_nif}', party_style),
        Paragraph(f'<b>Dirección:</b> {sol_dir}', party_style),
        Paragraph(f'<b>Teléfono:</b> {sol_tel}', party_style),
        Paragraph(f'<b>Correo:</b> {sol_email}', party_style),
    ]
    destinatario_rows = [
        Paragraph('A · DESTINATARIO / PARTE REQUERIDA', party_header_style),
        Paragraph(f'<b>Entidad/Persona:</b> {des_nombre}', party_style),
    ]
    if des_cif:
        destinatario_rows.append(Paragraph(f'<b>CIF/NIF:</b> {des_cif}', party_style))
    destinatario_rows.append(Paragraph(f'<b>Domicilio/Dpto.:</b> {des_dir}', party_style))
    destinatario_rows.append(Paragraph(f'<b>Lugar y fecha:</b> {ciudad}, a {fecha_hoy}', party_style))

    parties_table = Table([[remitente_rows, destinatario_rows]], colWidths=[8.2 * cm, 8.4 * cm])
    parties_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), PAPER),
        ('BOX', (0, 0), (-1, -1), 0.75, PAPER_BORDER),
        ('LINEBEFORE', (1, 0), (1, -1), 0.5, PAPER_BORDER),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('TOPPADDING', (0, 0), (-1, -1), 9),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 9),
        ('LEFTPADDING', (0, 0), (-1, -1), 10),
        ('RIGHTPADDING', (0, 0), (-1, -1), 10),
    ]))
    story.append(parties_table)
    story.append(Spacer(1, 12))
    story.append(Paragraph(asunto_text, asunto_style))

    if template_type == 'baja_suministro':
        story.append(Paragraph(
            f'Por medio del presente escrito, yo, <b>{sol_nombre}</b>, con documento <b>{sol_nif}</b>, en mi condición de titular '
            f'del contrato suscrito con su entidad'
            + (f' bajo la referencia/código <b>{ref_contrato}</b>' if ref_contrato else '')
            + (f' con fecha solicitada de baja <b>{fecha_hecho}</b>' if fecha_hecho else '')
            + ', comparezco y comunico formalmente mi voluntad irrevocable de causar <b>BAJA DEFINITIVA</b> en el servicio contratado.',
            body_style,
        ))
        story.append(Paragraph('FUNDAMENTOS JURÍDICOS Y NORMATIVA DE APLICACIÓN', bold_body_style))
        story.append(Paragraph(
            'Esta solicitud se ampara en el artículo 68 y concordantes del Real Decreto Legislativo 1/2007, de 16 de noviembre (TRLGDCU), '
            'así como en el artículo 7 del Real Decreto 899/2009 (Carta de derechos del usuario de los servicios de comunicaciones electrónicas) '
            'y la legislación sectorial energética aplicable.',
            legal_cite_style,
        ))
        story.append(Paragraph(
            'La normativa garantiza el derecho a solicitar la baja por el mismo canal empleado para contratar, '
            'siendo efectiva en un plazo máximo de dos (2) días hábiles desde la recepción fehaciente en telecomunicaciones.',
            legal_cite_style,
        ))
        if explicacion:
            story.append(Paragraph('MOTIVACIÓN Y DETALLES DE LA SOLICITUD', bold_body_style))
            story.append(Paragraph(explicacion, body_style))

        story.append(Paragraph('POR TODO ELLO, SOLICITO Y REQUIERO', bold_body_style))
        for idx, line in enumerate([
            'Que se tramite de manera inmediata la baja definitiva del contrato referenciado dentro del plazo legal establecido.',
            'El cese inmediato de cuotas periódicas y facturación ordinaria desde el cumplimiento del plazo legal de efectividad.',
            'En caso de existir equipos cedidos o en alquiler (routers, decodificadores), la indicación por escrito del punto y forma de devolución sin coste.',
            'La remisión a mis datos de contacto de un comprobante o número de referencia fehaciente de tramitación de baja.',
        ], 1):
            story.append(Paragraph(f'{idx}. {line}', body_style))
        story.append(Paragraph(
            'Advierto expresamente que el mantenimiento de cargos indebidos o la inclusión de mis datos en ficheros de solvencia patrimonial '
            'motivará las correspondientes reclamaciones ante Consumo, la Oficina de Atención al Usuario de Telecomunicaciones y la AEPD.',
            body_style,
        ))

    elif template_type == 'reclamar_fianza':
        story.append(Paragraph(
            f'Por medio del presente escrito, yo, <b>{sol_nombre}</b>, con documento <b>{sol_nif}</b>, en mi condición de anterior arrendatario '
            f'del inmueble sito en ' + (f'<b>{ref_contrato}</b>' if ref_contrato else 'el domicilio arrendado')
            + ', comparezco y le <b>REQUIERO</b> la devolución íntegra de la cantidad depositada en concepto de fianza legal'
            + (f', por importe de <b>{cuantia} €</b>' if cuantia else '') + '.',
            body_style,
        ))
        story.append(Paragraph('HECHOS Y FUNDAMENTO JURÍDICO', bold_body_style))
        hechos_fianza = (
            f'Con fecha <b>{fecha_hecho}</b> se formalizó la resolución del arrendamiento y la entrega efectiva de las llaves, '
            if fecha_hecho else
            'Habiéndose producido la resolución del contrato de arrendamiento y la entrega efectiva de llaves, '
        )
        hechos_fianza += (
            'quedando la vivienda libre, en debidas condiciones de conservación y con las rentas y suministros liquidados hasta dicha fecha.'
        )
        story.append(Paragraph(hechos_fianza, body_style))
        story.append(Paragraph(
            'El <b>artículo 36.4 de la Ley 29/1994, de 24 de noviembre, de Arrendamientos Urbanos (LAU)</b> establece:<br/>'
            '<i>«El saldo de la fianza en metálico que deba ser restituido al arrendatario al final del arriendo, devengará el interés legal, '
            'transcurrido un mes desde la entrega de las llaves por el mismo sin que se hubiere hecho efectiva dicha restitución».</i>',
            legal_cite_style,
        ))
        if explicacion:
            story.append(Paragraph('OBSERVACIONES ADICIONALES', bold_body_style))
            story.append(Paragraph(explicacion, body_style))

        story.append(Paragraph('POR TODO ELLO, LE REQUIERO FORMALMENTE', bold_body_style))
        story.append(Paragraph(
            'En el plazo improrrogable de <b>siete (7) días naturales</b> desde la recepción del presente escrito, proceda al abono íntegro '
            'de la fianza depositada' + (f' (<b>{cuantia} €</b>)' if cuantia else '')
            + ' mediante transferencia a la cuenta bancaria facilitada.',
            body_style,
        ))
        story.append(Paragraph(
            'Transcurrido dicho plazo sin reembolso ni justificación mediante facturas oficiales con IVA de reparaciones reales '
            '(no bastando meros presupuestos), interpondré demanda de <b>Juicio Verbal por reclamación de cantidad</b> ante el Juzgado de Primera '
            'Instancia competente, reclamando principal, intereses legales devengados y costas que procedan.',
            body_style,
        ))

    elif template_type == 'instancia_general':
        story.append(Paragraph(
            f'El/La abajo firmante, <b>{sol_nombre}</b>, mayor de edad, con documento <b>{sol_nif}</b> '
            f'y domicilio a efectos de notificaciones en {sol_dir}, comparece ante <b>{des_nombre}</b> y, como mejor proceda en Derecho, manifiesta:',
            body_style,
        ))
        story.append(Paragraph('I. EXPONE', bold_body_style))
        expone_text = explicacion or (
            'Que concurren en el/la interesado/a los requisitos legalmente exigibles para formular la presente solicitud, '
            'adjuntando la documentación acreditativa correspondiente.'
        )
        if fecha_hecho:
            expone_text = f'Con fecha/referencia {fecha_hecho}: ' + expone_text
        story.append(Paragraph(expone_text, body_style))
        story.append(Paragraph('FUNDAMENTO LEGAL', bold_body_style))
        story.append(Paragraph(
            'Se formula este escrito al amparo del <b>artículo 66 de la Ley 39/2015, de 1 de octubre, del Procedimiento Administrativo Común '
            'de las Administraciones Públicas (LPAC)</b>, y del derecho a presentar escritos por cualquiera de los registros del artículo 16.',
            legal_cite_style,
        ))
        story.append(Paragraph('II. SOLICITA', bold_body_style))
        solicita_text = ref_contrato or 'Que se tenga por presentado este escrito, se admita a trámite y se resuelva conforme a Derecho.'
        story.append(Paragraph(
            f'1. Que teniendo por presentado este escrito en tiempo y forma, sea admitido a trámite.<br/>'
            f'2. <b>Petición concreta:</b> {solicita_text}<br/>'
            f'3. Que se dicte y notifique resolución expresa motivada en el plazo legalmente previsto.',
            body_style,
        ))

    else:
        story.append(Paragraph(
            f'Por medio del presente escrito, yo, <b>{sol_nombre}</b>, con documento <b>{sol_nif}</b>, en mi condición de consumidor y usuario, '
            f'formulo <b>RECLAMACIÓN FORMAL EXTRAJUDICIAL</b>'
            + (f' en relación con el pedido/contrato <b>{ref_contrato}</b>' if ref_contrato else '') + '.',
            body_style,
        ))
        story.append(Paragraph('EXPOSICIÓN DE LOS HECHOS', bold_body_style))
        hechos_consumo = explicacion or (
            'El producto o servicio contratado presenta falta de conformidad, avería o incumplimiento contractual '
            'sin haber recibido hasta la fecha una solución satisfactoria conforme a la legislación vigente.'
        )
        if fecha_hecho:
            hechos_consumo = f'Fecha de compra/contratación o incidencia: {fecha_hecho}. ' + hechos_consumo
        story.append(Paragraph(hechos_consumo, body_style))
        story.append(Paragraph('NORMATIVA DE PROTECCIÓN AL CONSUMIDOR', bold_body_style))
        story.append(Paragraph(
            'El Real Decreto Legislativo 1/2007 (TRLGDCU), reformado por el Real Decreto-ley 7/2021, garantiza 3 años de conformidad en bienes '
            'nuevos (presunción de origen en los 2 primeros años) y obliga al vendedor a reparar, sustituir, rebajar el precio o resolver el contrato '
            'sin coste, debiendo contestar por escrito en el plazo máximo de 30 días.',
            legal_cite_style,
        ))
        story.append(Paragraph('POR ELLO, SOLICITO Y REQUIERO', bold_body_style))
        story.append(Paragraph(
            '1. La subsanación inmediata mediante reparación, sustitución o reembolso íntegro'
            + (f' (<b>{cuantia} €</b>)' if cuantia else '') + '.',
            body_style,
        ))
        story.append(Paragraph(
            '2. Respuesta motivada por escrito en un plazo no superior a <b>diez (10) días hábiles</b> desde la recepción de esta reclamación.',
            body_style,
        ))
        story.append(Paragraph(
            'De no recibir solución satisfactoria, elevaré la reclamación ante la OMIC, los Servicios de Consumo autonómicos y la Junta Arbitral '
            'de Consumo, sin perjuicio de las acciones judiciales oportunas.',
            body_style,
        ))

    story.append(Spacer(1, 16))
    sig_buffer = parse_safe_signature(data.get('signature_data'))
    if sig_buffer is not None:
        sig_img = RLImage(sig_buffer, width=5.2 * cm, height=1.75 * cm, kind='proportional')
        sig_img.hAlign = 'LEFT'
        sig_block = [sig_img, Spacer(1, 4)]
    else:
        sig_block = [Spacer(1, 34)]

    cierre = [
        Paragraph(f'En {ciudad}, a {fecha_hoy}.', body_style),
        Spacer(1, 18),
        Paragraph('Firma del/de la solicitante:', bold_body_style),
        *sig_block,
        HRFlowable(width='42%', thickness=0.6, color=INK_SOFT, hAlign='LEFT', spaceAfter=4),
        Paragraph(f'<b>Fdo.: {sol_nombre}</b>', body_style),
        Paragraph(f'DNI/NIE/Pasaporte: {sol_nif}', party_style),
        Spacer(1, 12),
        Paragraph(
            '<i>Aviso: Conserve resguardo fehaciente de envío (burofax, correo certificado con acuse o registro electrónico con CSV).</i>',
            ParagraphStyle('Footnote', parent=styles['Normal'], fontSize=7.8, textColor=MUTED, alignment=1),
        ),
    ]
    story.append(KeepTogether(cierre))

    doc.build(story, onFirstPage=_draw_page_chrome, onLaterPages=_draw_page_chrome)
    buffer.seek(0)
    return buffer
