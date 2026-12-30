"""
HagaClic — Servidor Flask endurecido y API REST de trámites ciudadanos.

Medidas de seguridad implementadas:
- CSP estricta con nonce criptográfico por petición en script-src.
- Cabeceras de seguridad (X-Content-Type-Options, X-Frame-Options, Referrer-Policy,
  Permissions-Policy, COOP, CORP y HSTS en producción HTTPS).
- Validación de Fetch Metadata (Sec-Fetch-Site) en rutas POST de API.
- Límite de tamaño de petición (MAX_CONTENT_LENGTH = 1 MB).
- Limitador de tasa en memoria por IP para /api/chat y /api/generar-carta-pdf.
- Validación estricta de tipos, allowlists y longitudes en todos los endpoints.
- Sin exposición de trazas ni errores internos al cliente.
- Host seguro por defecto (127.0.0.1) y debug=False por defecto.
"""

import json
import os
import re
import secrets
import threading
import time
from collections import defaultdict, deque

from flask import Flask, g, jsonify, render_template, request, send_file

import asistente_service
import orientacion_service
from ccaa_data import CCAA_DATA
from pdf_generator import FIELD_LIMITS, MAX_SIGNATURE_B64_LEN, build_pdf_buffer, parse_safe_signature
from search_config import (
    ALLOWED_TEMPLATES,
    INTENTS_MAP,
    STEM_MAPPINGS,
    STOPWORDS,
    normalize_text,
)

app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 1 * 1024 * 1024  # 1 MB máximo por petición
app.config['JSON_AS_ASCII'] = False

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TRAMITES_FILE = os.path.join(BASE_DIR, 'data', 'tramites.json')
STATIC_DIR = os.path.join(BASE_DIR, 'static')

# Caché de trámites basada en mtime del archivo (recarga automática si cambia JSON)
_tramites_cache = {'mtime': None, 'data': []}
_tramites_lock = threading.Lock()

# Limitador de tasa ligero por IP y bucket
_rate_buckets = defaultdict(deque)
_rate_lock = threading.Lock()

_TRAMITE_ID_RE = re.compile(r'^[a-z0-9-]{1,64}$')
_EMAIL_RE = re.compile(r'^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,24}$')
_STOPWORDS_SET = set(STOPWORDS)

# Orden de carga de los scripts locales que se embeben inline
JS_BUNDLE_ORDER = (
    'qr.js',
    'pdf_client.js',
    'search_engine.js',
    'app.js',
)


def load_tramites():
    with _tramites_lock:
        try:
            mtime = os.path.getmtime(TRAMITES_FILE)
        except OSError:
            return []
        if _tramites_cache['mtime'] != mtime:
            with open(TRAMITES_FILE, 'r', encoding='utf-8') as f:
                _tramites_cache['data'] = json.load(f)
            _tramites_cache['mtime'] = mtime
        return list(_tramites_cache['data'])


def load_inline_assets():
    css = ''
    js_parts = []
    try:
        with open(os.path.join(STATIC_DIR, 'css', 'style.css'), 'r', encoding='utf-8') as f:
            css = f.read()
    except OSError:
        css = ''

    for filename in JS_BUNDLE_ORDER:
        path = os.path.join(STATIC_DIR, 'js', filename)
        if os.path.isfile(path):
            with open(path, 'r', encoding='utf-8') as f:
                js_parts.append(f'// === {filename} ===\n' + f.read())

    # Evitar cualquier secuencia '</script' literal dentro de inline JS
    combined_js = '\n\n'.join(js_parts).replace('</script', '<\\/script')
    return css, combined_js


def _is_rate_limited(bucket_name, max_requests, window_seconds):
    ip = (request.remote_addr or 'unknown').strip()[:64]
    key = (bucket_name, ip)
    now = time.monotonic()
    with _rate_lock:
        dq = _rate_buckets[key]
        while dq and now - dq[0] > window_seconds:
            dq.popleft()
        if len(dq) >= max_requests:
            return True
        dq.append(now)
    return False


@app.before_request
def before_request_security():
    g.csp_nonce = secrets.token_urlsafe(16)

    # Protección Fetch Metadata en peticiones mutantes de API
    if request.method == 'POST' and request.path.startswith('/api/'):
        site = request.headers.get('Sec-Fetch-Site')
        if site and site not in ('same-origin', 'same-site', 'none'):
            return jsonify({'error': 'Solicitud cruzada no permitida'}), 403


@app.after_request
def add_security_headers(response):
    nonce = getattr(g, 'csp_nonce', '')
    csp = '; '.join([
        "default-src 'self'",
        f"script-src 'nonce-{nonce}' 'strict-dynamic' 'report-sample'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: blob:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "frame-ancestors 'none'",
        "form-action 'self'",
    ])
    response.headers['Content-Security-Policy'] = csp
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'DENY'
    response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
    response.headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=(), payment=()'
    response.headers['Cross-Origin-Opener-Policy'] = 'same-origin-allow-popups'
    response.headers['Cross-Origin-Resource-Policy'] = 'same-origin'
    response.headers['Vary'] = 'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site'

    if request.is_secure:
        response.headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'

    if request.path.startswith('/api/'):
        response.headers['Cache-Control'] = 'no-store, max-age=0'
    elif response.mimetype == 'text/html':
        response.headers['Cache-Control'] = 'no-cache, must-revalidate'
    return response


@app.errorhandler(413)
def payload_too_large(_err):
    return jsonify({'error': 'La solicitud supera el tamaño máximo permitido (1 MB).'}), 413


@app.errorhandler(404)
def not_found(_err):
    if request.path.startswith('/api/'):
        return jsonify({'error': 'Recurso no encontrado'}), 404
    return 'Página no encontrada', 404


def search_tramites_scored(query='', categoria=None):
    all_tramites = load_tramites()
    if not query and (not categoria or categoria.lower() == 'todas'):
        return [(10, item) for item in all_tramites]

    clean_query = normalize_text(query)
    tokens = [t for t in clean_query.split() if t not in _STOPWORDS_SET and len(t) > 1]

    scored_results = []
    for item in all_tramites:
        if categoria and categoria.lower() != 'todas' and item['categoria'].lower() != categoria.lower():
            continue

        score = 0
        norm_title = normalize_text(item['titulo'])
        norm_resumen = normalize_text(item['resumen'])
        norm_keywords = [normalize_text(kw) for kw in item.get('palabras_clave', [])]

        if clean_query:
            if clean_query in norm_title:
                score += 50
            if clean_query in norm_resumen:
                score += 25

            for stem, target_id, weight in STEM_MAPPINGS:
                if item['id'] == target_id and stem in clean_query:
                    score += weight

            for token in tokens:
                if f' {token} ' in f' {norm_title} ':
                    score += 22
                elif token in norm_title:
                    score += 12
                if f' {token} ' in f' {norm_resumen} ':
                    score += 10
                for kw in norm_keywords:
                    if token == kw:
                        score += 28
                    elif f' {token} ' in f' {kw} ':
                        score += 20
                    elif len(token) >= 5 and token in kw:
                        score += 12

                if token in INTENTS_MAP and item['id'] in INTENTS_MAP[token]:
                    score += 45
        else:
            score = 10

        if score > 0 or not clean_query:
            scored_results.append((score, item))

    scored_results.sort(key=lambda x: x[0], reverse=True)
    return scored_results


def search_tramites(query='', categoria=None):
    return [item for _score, item in search_tramites_scored(query, categoria)]


@app.route('/')
def index():
    tramites = load_tramites()
    categorias = sorted(list(set(t['categoria'] for t in tramites)))
    inline_css, inline_js = load_inline_assets()
    return render_template(
        'index.html',
        tramites=tramites,
        categorias=categorias,
        ccaa_list=CCAA_DATA,
        inline_css=inline_css,
        inline_js=inline_js,
        csp_nonce=g.csp_nonce,
    )


@app.route('/api/health')
def api_health():
    return jsonify({'status': 'ok', 'tramites': len(load_tramites()), 'ccaa': len(CCAA_DATA)})


@app.route('/api/ccaa')
def api_ccaa():
    return jsonify({'ccaa': CCAA_DATA})


@app.route('/api/tramites')
def api_tramites():
    q = (request.args.get('q') or '').strip()[:200]
    categoria = (request.args.get('categoria') or '').strip()[:80]

    scored = search_tramites_scored(q, categoria)
    if not scored and categoria and categoria.lower() != 'todas':
        scored = search_tramites_scored(q, 'todas')

    results = [item for _score, item in scored]
    top_score = scored[0][0] if scored else 0

    orientacion = orientacion_service.find_guidance_for_query(q) if q else None
    orientacion_score = orientacion.get('score_orientacion', 0) if orientacion else 0

    # Solo priorizar la orientación asistida si no hay coincidencias sólidas en el catálogo
    priorizar_orientacion = bool(
        orientacion
        and (
            not results
            or (
                orientacion.get('tipo') != 'instancia-general-ciudadana'
                and top_score < 40
                and orientacion_score >= 30
            )
        )
    )

    return jsonify({
        'total': len(results),
        'query': q,
        'categoria': categoria,
        'tramites': results,
        'orientacion_asistida': orientacion,
        'priorizar_orientacion': priorizar_orientacion,
    })


@app.route('/api/orientacion')
def api_orientacion():
    q = (request.args.get('q') or '').strip()[:200]
    orientacion = orientacion_service.find_guidance_for_query(q)
    if orientacion:
        return jsonify(orientacion)
    return jsonify({'error': 'No se especificó consulta válida (mínimo 3 caracteres)'}), 400


@app.route('/api/chat', methods=['POST'])
def api_chat():
    if _is_rate_limited('chat', max_requests=60, window_seconds=60):
        resp = jsonify({'error': 'Demasiadas consultas en poco tiempo. Espera un momento.'})
        resp.headers['Retry-After'] = '30'
        return resp, 429

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({'error': 'Formato JSON inválido'}), 400

    raw_message = payload.get('message', '')
    if not isinstance(raw_message, str):
        return jsonify({'error': 'El mensaje debe ser texto'}), 400
    message = raw_message.strip()[:1000]
    if not message:
        return jsonify({'error': 'Mensaje vacío'}), 400

    raw_history = payload.get('history', [])
    history = []
    if isinstance(raw_history, list):
        for turn in raw_history[-10:]:
            if isinstance(turn, dict):
                role = turn.get('role')
                text = turn.get('text')
                if role in ('user', 'bot') and isinstance(text, str):
                    history.append({'role': role, 'text': text.strip()[:1000]})

    all_tramites = load_tramites()
    resultado = asistente_service.generar_respuesta_asistente(message, history, all_tramites)
    return jsonify(resultado)


@app.route('/api/tramite/<tramite_id>')
def api_tramite_detail(tramite_id):
    if not _TRAMITE_ID_RE.match(tramite_id):
        return jsonify({'error': 'Identificador de trámite inválido'}), 400
    for item in load_tramites():
        if item['id'] == tramite_id:
            return jsonify(item)
    return jsonify({'error': 'Trámite no encontrado'}), 404


@app.route('/api/generar-carta-pdf', methods=['POST'])
def api_generar_pdf():
    if _is_rate_limited('pdf', max_requests=25, window_seconds=60):
        resp = jsonify({'error': 'Demasiadas descargas de PDF seguidas. Espera un momento.'})
        resp.headers['Retry-After'] = '30'
        return resp, 429

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({'error': 'Datos inválidos o JSON mal formado'}), 400

    template_type = str(payload.get('template_type', 'reclamacion_empresa')).strip()
    if template_type not in ALLOWED_TEMPLATES:
        return jsonify({'error': 'Tipo de plantilla no permitido'}), 400

    cleaned = {}
    for field, max_len in FIELD_LIMITS.items():
        val = payload.get(field, '')
        if val is None:
            val = ''
        if not isinstance(val, (str, int, float)):
            return jsonify({'error': f'El campo {field} tiene un formato inválido'}), 400
        cleaned[field] = str(val).strip()[:max_len]

    if not cleaned['solicitante_nombre'] or not cleaned['solicitante_nif'] or not cleaned['destinatario_nombre']:
        return jsonify({
            'error': 'Faltan datos obligatorios: nombre y DNI/NIE/pasaporte del solicitante, y nombre del destinatario.'
        }), 400

    if cleaned['solicitante_email'] and not _EMAIL_RE.match(cleaned['solicitante_email']):
        return jsonify({'error': 'El correo electrónico indicado no parece válido.'}), 400

    raw_sig = payload.get('signature_data', '')
    if raw_sig:
        if not isinstance(raw_sig, str) or len(raw_sig) > MAX_SIGNATURE_B64_LEN:
            return jsonify({'error': 'La firma adjunta no es válida o supera el tamaño permitido.'}), 400
        try:
            parse_safe_signature(raw_sig)
        except ValueError as exc:
            return jsonify({'error': str(exc)}), 400
        cleaned['signature_data'] = raw_sig.strip()

    try:
        pdf_buffer = build_pdf_buffer(template_type, cleaned)
        first_token = cleaned['solicitante_nombre'].split()[0] if cleaned['solicitante_nombre'].split() else 'ciudadano'
        clean_name = re.sub(r'[^a-zA-Z0-9_-]', '', normalize_text(first_token))[:32] or 'ciudadano'
        filename = f'carta_hagaclic_{template_type}_{clean_name}.pdf'

        return send_file(
            pdf_buffer,
            mimetype='application/pdf',
            as_attachment=True,
            download_name=filename,
        )
    except Exception:
        app.logger.exception('Error generando PDF para plantilla=%s', template_type)
        return jsonify({'error': 'No se pudo generar el documento PDF en el servidor. Inténtalo de nuevo.'}), 500


if __name__ == '__main__':
    host = os.environ.get('HOST', '127.0.0.1')
    port = int(os.environ.get('PORT', '5000'))
    debug = os.environ.get('FLASK_DEBUG', '0') == '1'
    print(f'HagaClic iniciado en http://{host}:{port} (debug={debug})')
    app.run(host=host, port=port, debug=debug)
