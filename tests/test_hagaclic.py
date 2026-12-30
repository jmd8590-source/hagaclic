"""
Suite integral de pruebas de seguridad, API, PDF, datos y build estático de HagaClic.
Ejecutar: python -m unittest discover -s tests -v
"""

import json
import os
import re
import unittest

import app as hagaclic_app
import asistente_service
import build_static
import orientacion_service
from pdf_generator import build_pdf_buffer, sanitize_pdf_text

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class HagaClicSecurityAndFunctionalTests(unittest.TestCase):
    def setUp(self):
        hagaclic_app.app.config['TESTING'] = True
        with hagaclic_app._rate_lock:
            hagaclic_app._rate_buckets.clear()
        self.client = hagaclic_app.app.test_client()

    def test_index_security_headers_and_csp_nonce(self):
        resp = self.client.get('/')
        self.assertEqual(resp.status_code, 200)
        csp = resp.headers.get('Content-Security-Policy', '')
        self.assertIn("script-src 'nonce-", csp)
        self.assertIn("object-src 'none'", csp)
        self.assertIn("frame-ancestors 'none'", csp)
        self.assertEqual(resp.headers.get('X-Content-Type-Options'), 'nosniff')
        self.assertEqual(resp.headers.get('X-Frame-Options'), 'DENY')
        self.assertEqual(resp.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin')
        self.assertEqual(resp.headers.get('Cross-Origin-Opener-Policy'), 'same-origin-allow-popups')
        self.assertEqual(resp.headers.get('Cross-Origin-Resource-Policy'), 'same-origin')
        self.assertIn('Permissions-Policy', resp.headers)

        nonce_match = re.search(r"'nonce-([^']+)'", csp)
        self.assertIsNotNone(nonce_match)
        nonce = nonce_match.group(1)
        body = resp.data.decode('utf-8')
        self.assertIn(f'nonce="{nonce}"', body)
        self.assertIsNone(re.search(r'(?<!Cero )\beval\s*\(', body))

    def test_catalog_count_and_verified_data(self):
        tramites = hagaclic_app.load_tramites()
        self.assertEqual(len(tramites), 12)
        for t in tramites:
            self.assertTrue(t['id'])
            self.assertTrue(t['organismo'])
            self.assertTrue(t['enlace_oficial'].startswith('https://'))
            self.assertNotIn('citapreviadni.es', t['enlace_oficial'])
            self.assertNotIn('/fecha/', t['enlace_oficial'])

        by_id = {t['id']: t for t in tramites}
        self.assertIn('1.5', by_id['transferencia-vehiculo-dgt']['coste'])
        self.assertIn('55,70', by_id['transferencia-vehiculo-dgt']['coste'])
        self.assertIn('9,84', by_id['cita-previa-extranjeria']['coste'])
        self.assertIn('16,08', by_id['cita-previa-extranjeria']['coste'])
        self.assertIn('no suele incluirse', by_id['renovar-dni']['pasos'][0]['descripcion'])

    def test_search_priority_and_word_boundaries(self):
        # 'ayuntamiento' en 'empadronarme en el ayuntamiento' debe priorizar el catálogo
        r = self.client.get('/api/tramites?q=empadronarme+en+el+ayuntamiento')
        self.assertEqual(r.status_code, 200)
        data = r.get_json()
        self.assertEqual(data['tramites'][0]['id'], 'empadronarse')
        self.assertFalse(data['priorizar_orientacion'])

        # 'gestion' NO debe disparar fallecimiento-herencia por contener 'tio'
        g = orientacion_service.find_guidance_for_query('gestion cualquiera')
        self.assertNotEqual(g['tipo'], 'fallecimiento-herencia')

    def test_assistant_expert_and_calculator_action(self):
        tramites = hagaclic_app.load_tramites()
        res_catalog = asistente_service.generar_respuesta_asistente('quiero cobrar el paro sepe', [], tramites)
        self.assertEqual(res_catalog['fuente'], 'catalogo_hagaclic')
        calc_actions = [a for a in res_catalog['acciones'] if a['tipo'] == 'calculadora']
        self.assertTrue(calc_actions)
        self.assertEqual(calc_actions[0]['preset'], 'desempleo')

        res_imv = asistente_service.generar_respuesta_asistente('como pedir el ingreso minimo vital', [], tramites)
        self.assertIn('INSS', res_imv['organismo'])

        # Verificar que el endpoint rechaza JSON no-dict y mensajes vacíos
        self.assertEqual(self.client.post('/api/chat', json=['invalid']).status_code, 400)
        self.assertEqual(self.client.post('/api/chat', json={'message': '   '}).status_code, 400)
        self.assertEqual(self.client.post('/api/chat', json={'message': 123}).status_code, 400)

    def test_cross_site_post_blocked(self):
        resp = self.client.post(
            '/api/chat',
            json={'message': 'hola'},
            headers={'Sec-Fetch-Site': 'cross-site'},
        )
        self.assertEqual(resp.status_code, 403)

    def test_tramite_detail_validation(self):
        self.assertEqual(self.client.get('/api/tramite/renovar-dni').status_code, 200)
        self.assertEqual(self.client.get('/api/tramite/no-existe-id').status_code, 404)
        self.assertEqual(self.client.get('/api/tramite/bad$id').status_code, 400)

    def test_pdf_endpoint_validation_and_xml_injection_resistance(self):
        self.assertEqual(self.client.post('/api/generar-carta-pdf', json=['bad']).status_code, 400)
        self.assertEqual(
            self.client.post(
                '/api/generar-carta-pdf',
                json={'template_type': 'evil_tpl', 'solicitante_nombre': 'Ana', 'solicitante_nif': '12345678Z', 'destinatario_nombre': 'Empresa'},
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                '/api/generar-carta-pdf',
                json={
                    'template_type': 'reclamacion_empresa',
                    'solicitante_nombre': 'Ana',
                    'solicitante_nif': '12345678Z',
                    'solicitante_email': 'correo-invalido',
                    'destinatario_nombre': 'Tienda',
                },
            ).status_code,
            400,
        )

        # Intento de inyección XML ReportLab + caracteres especiales + emoji + nombre simbólico
        for tpl in ('baja_suministro', 'reclamar_fianza', 'reclamacion_empresa', 'instancia_general'):
            resp = self.client.post(
                '/api/generar-carta-pdf',
                json={
                    'template_type': tpl,
                    'solicitante_nombre': '!!! <script>alert(1)</script> María José',
                    'solicitante_nif': '12345678Z',
                    'solicitante_direccion': 'C/ Alcalá & Mayor 5 < 10',
                    'solicitante_email': 'maria@ejemplo.es',
                    'destinatario_nombre': 'Entidad <img src="http://attacker.invalid/x.png"/> S.A.',
                    'referencia_contrato': 'REF-123 & 456',
                    'cuantia': '850,00',
                    'explicacion_hechos': 'Texto con <b>tag</b>, 5 < 10, 8 > 2 y emoji 🎉\nSegunda línea.',
                    'ciudad_firma': 'Sevilla',
                },
            )
            self.assertEqual(resp.status_code, 200, f'Fallo generando {tpl}: {resp.data}')
            self.assertEqual(resp.mimetype, 'application/pdf')
            self.assertTrue(resp.data.startswith(b'%PDF-'))

        self.assertNotIn('🎉', sanitize_pdf_text('Hola 🎉 mundo'))
        buf = build_pdf_buffer('instancia_general', {
            'solicitante_nombre': 'Juan & Co',
            'solicitante_nif': '12345678Z',
            'destinatario_nombre': 'Ayuntamiento',
            'explicacion_hechos': 'a < b & c > d',
        })
        self.assertTrue(buf.getvalue().startswith(b'%PDF-'))

    def test_ccaa_endpoint_and_urls(self):
        resp = self.client.get('/api/ccaa')
        self.assertEqual(resp.status_code, 200)
        ccaa_list = resp.get_json()['ccaa']
        self.assertEqual(len(ccaa_list), 19)
        codes = {c['code'] for c in ccaa_list}
        self.assertIn('MD', codes)
        self.assertIn('CT', codes)
        self.assertIn('CE', codes)
        self.assertIn('ML', codes)
        for c in ccaa_list:
            self.assertTrue(c['empleo_url'].startswith('https://'))
            self.assertTrue(c['sede_url'].startswith('https://'))
            self.assertTrue(c['itp_general'])

    def test_signature_validation_and_pdf_embedding(self):
        import base64
        import io
        from PIL import Image as PILImage

        # Crear PNG válido de firma de 200×60
        img = PILImage.new('RGB', (200, 60), (255, 255, 255))
        buf_png = io.BytesIO()
        img.save(buf_png, format='PNG')
        png_data_url = 'data:image/png;base64,' + base64.b64encode(buf_png.getvalue()).decode('ascii')

        # Crear JPEG válido de firma de 200×60
        buf_jpg = io.BytesIO()
        img.save(buf_jpg, format='JPEG', quality=85)
        jpg_data_url = 'data:image/jpeg;base64,' + base64.b64encode(buf_jpg.getvalue()).decode('ascii')

        base_payload = {
            'template_type': 'reclamar_fianza',
            'solicitante_nombre': 'María García',
            'solicitante_nif': '12345678Z',
            'destinatario_nombre': 'Juan Propietario',
            'cuantia': '850,00',
        }

        for sig in (png_data_url, jpg_data_url):
            resp = self.client.post('/api/generar-carta-pdf', json={**base_payload, 'signature_data': sig})
            self.assertEqual(resp.status_code, 200)
            self.assertTrue(resp.data.startswith(b'%PDF-'))

        # Rechazar vectores maliciosos: SVG, HTML, cabecera falsa, tamaño excesivo, tipo no string
        bad_sigs = [
            'data:image/svg+xml;base64,' + base64.b64encode(b'<svg onload=alert(1)/>').decode('ascii'),
            'data:text/html;base64,' + base64.b64encode(b'<script>alert(1)</script>').decode('ascii'),
            'data:image/png;base64,' + base64.b64encode(b'NOT_A_REAL_PNG_BYTES').decode('ascii'),
            'data:image/jpeg;base64,' + ('A' * 125000),
            12345,
        ]
        for bad in bad_sigs:
            resp = self.client.post('/api/generar-carta-pdf', json={**base_payload, 'signature_data': bad})
            self.assertEqual(resp.status_code, 400, f'Se esperaba 400 para firma inválida: {str(bad)[:40]}')

    def test_rate_limit_pdf(self):
        payload = {
            'template_type': 'instancia_general',
            'solicitante_nombre': 'Test User',
            'solicitante_nif': '12345678Z',
            'destinatario_nombre': 'Ayuntamiento',
        }
        codes = [self.client.post('/api/generar-carta-pdf', json=payload).status_code for _ in range(26)]
        self.assertEqual(codes[-1], 429)

    def test_static_build_and_headers_integrity(self):
        build_static.build()
        index_path = os.path.join(BASE_DIR, 'index.html')
        headers_path = os.path.join(BASE_DIR, '_headers')
        self.assertTrue(os.path.isfile(index_path))
        self.assertTrue(os.path.isfile(headers_path))

        with open(index_path, 'r', encoding='utf-8') as f:
            html = f.read()
        with open(headers_path, 'r', encoding='utf-8') as f:
            headers = f.read()

        self.assertNotIn('{{ csp_nonce }}', html)
        self.assertNotIn('{% if', html)
        self.assertIsNone(re.search(r'(?<!Cero )\beval\s*\(', html))
        self.assertIn('window.__HAGACLIC_DATA__', html)
        self.assertIn('"itp_general"', html)
        self.assertIn("'sha256-", headers)
        self.assertIn('X-Frame-Options: DENY', headers)
        self.assertIn('X-Content-Type-Options: nosniff', headers)


if __name__ == '__main__':
    unittest.main()
