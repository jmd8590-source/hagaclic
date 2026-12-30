"""
build_static.py — HagaClic
Genera un index.html completamente autocontenido para despliegue en
Cloudflare Pages, GitHub Pages o apertura directa en navegador, y un archivo
_headers con cabeceras de seguridad y hashes SHA-256 CSP para Cloudflare Pages.

Uso:  python build_static.py
Salida:
  - index.html (raíz del proyecto, con catálogo, buscador, orientación,
    asistente local, QR real y generador PDF en cliente 100% autónomos)
  - _headers   (políticas de seguridad listas para Cloudflare Pages)
"""

import base64
import hashlib
import json
import os
import re

from asistente_service import TRAMITES_EXPERTO
from ccaa_data import CCAA_DATA
from orientacion_service import KNOWLEDGE_DOMAINS
from search_config import INTENTS_MAP, STEM_MAPPINGS, STOPWORDS

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

JS_BUNDLE_ORDER = (
    'qr.js',
    'pdf_client.js',
    'search_engine.js',
    'app.js',
)


def read_file(path):
    with open(path, 'r', encoding='utf-8') as f:
        return f.read()


def safe_json_for_script(obj):
    """Serializa JSON de forma segura para incrustarlo dentro de <script>."""
    raw = json.dumps(obj, ensure_ascii=False, separators=(',', ':'))
    return (
        raw.replace('<', '\\u003c')
           .replace('>', '\\u003e')
           .replace('&', '\\u0026')
           .replace('\u2028', '\\u2028')
           .replace('\u2029', '\\u2029')
    )


def script_sha256(content):
    digest = hashlib.sha256(content.encode('utf-8')).digest()
    return f"'sha256-{base64.b64encode(digest).decode('ascii')}'"


def build():
    print('Generando paquete estático de HagaClic (paridad 100%)...')

    css = read_file(os.path.join(BASE_DIR, 'static', 'css', 'style.css'))
    js_parts = []
    for filename in JS_BUNDLE_ORDER:
        path = os.path.join(BASE_DIR, 'static', 'js', filename)
        if os.path.isfile(path):
            js_parts.append(f'// === {filename} ===\n' + read_file(path))
    js = '\n\n'.join(js_parts)

    with open(os.path.join(BASE_DIR, 'data', 'tramites.json'), 'r', encoding='utf-8') as f:
        tramites_data = json.load(f)

    bundle_data = {
        'tramites': tramites_data,
        'ccaa': CCAA_DATA,
        'stopwords': STOPWORDS,
        'intentsMap': INTENTS_MAP,
        'stemMappings': STEM_MAPPINGS,
        'knowledgeDomains': KNOWLEDGE_DOMAINS,
        'tramitesExperto': TRAMITES_EXPERTO,
    }

    embedded_data_js = (
        '// Datos embebidos por build_static.py (fuente única de verdad Python)\n'
        f'window.__HAGACLIC_DATA__ = {safe_json_for_script(bundle_data)};\n'
        'window.__TRAMITES_DATA__ = window.__HAGACLIC_DATA__.tramites;\n'
    )
    full_js = (embedded_data_js + '\n' + js).replace('</script', '<\\/script')

    html = read_file(os.path.join(BASE_DIR, 'templates', 'index.html'))

    # 1. Reemplazar los marcadores de nonce en scripts de cabecera (sin nonce en estático)
    html = html.replace(' nonce="{{ csp_nonce }}"', '')

    # 2. Extraer y sustituir bloques de CSS y JS inline mediante marcadores exactos
    #    (evitando tocar cualquier '{' o '}' dentro del CSS o JS incrustado)
    style_placeholder = '<!--__HAGACLIC_INLINE_CSS__-->'
    script_placeholder = '<!--__HAGACLIC_INLINE_JS__-->'

    html = re.sub(
        r'\{%\s*if inline_css\s*%\}.*?\{%\s*endif\s*%\}',
        style_placeholder,
        html,
        flags=re.DOTALL,
    )
    html = re.sub(
        r'\{%\s*if inline_js\s*%\}.*?\{%\s*endif\s*%\}',
        script_placeholder,
        html,
        flags=re.DOTALL,
    )

    # 3. Limpiar cualquier sintaxis Jinja2 restante ANTES de insertar CSS/JS reales
    html = re.sub(r'\{\{[^}]+\}\}', '', html)
    html = re.sub(r'\{%[^%]+%\}', '', html)

    # 4. Capturar todos los scripts inline pequeños para calcular sus hashes SHA-256
    inline_hashes = []
    for match in re.finditer(r'<script>(.*?)</script>', html, flags=re.DOTALL):
        inline_hashes.append(script_sha256(match.group(1)))
    inline_hashes.append(script_sha256(full_js))

    # 5. Insertar CSS y JS de forma literal (sin procesamiento regex posterior)
    html = html.replace(style_placeholder, f'<style>\n{css}\n</style>')
    html = html.replace(script_placeholder, f'<script>{full_js}</script>')

    output_path = os.path.join(BASE_DIR, 'index.html')
    with open(output_path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(html)

    # 6. Generar archivo _headers para Cloudflare Pages con CSP por hash SHA-256
    csp_policy = '; '.join([
        "default-src 'self'",
        f"script-src {' '.join(inline_hashes)}",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: blob:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "frame-ancestors 'none'",
        "form-action 'self'",
    ])
    headers_content = (
        '/*\n'
        f'  Content-Security-Policy: {csp_policy}\n'
        '  X-Content-Type-Options: nosniff\n'
        '  X-Frame-Options: DENY\n'
        '  Referrer-Policy: strict-origin-when-cross-origin\n'
        '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()\n'
        '  Cross-Origin-Opener-Policy: same-origin-allow-popups\n'
        '  Cross-Origin-Resource-Policy: same-origin\n'
        '  Strict-Transport-Security: max-age=31536000; includeSubDomains\n'
    )
    headers_path = os.path.join(BASE_DIR, '_headers')
    with open(headers_path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(headers_content)

    size_kb = len(html.encode('utf-8')) / 1024
    print(f'[OK] index.html generado: {size_kb:.1f} KB')
    print(f'   CSS: {len(css)/1024:.1f} KB')
    print(f'   JS total: {len(full_js)/1024:.1f} KB ({len(JS_BUNDLE_ORDER)} módulos + datos)')
    print(f'   Trámites catálogo: {len(tramites_data)} | Conocimiento experto: {len(TRAMITES_EXPERTO)} | Dominios: {len(KNOWLEDGE_DOMAINS)}')
    print(f'   _headers actualizado con {len(inline_hashes)} hashes SHA-256 CSP')


if __name__ == '__main__':
    build()
