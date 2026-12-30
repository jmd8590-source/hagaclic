"""
HagaClic — Configuración compartida de búsqueda semántica y validación.
Fuente única de verdad utilizada tanto por el servidor Flask como por
build_static.py al generar el paquete estático para Cloudflare/GitHub Pages.
"""

import re
import unicodedata

# Plantillas PDF permitidas (allowlist estricta)
ALLOWED_TEMPLATES = (
    'baja_suministro',
    'reclamar_fianza',
    'reclamacion_empresa',
    'instancia_general',
)

# Stopwords habituales en español (normalizadas sin tildes)
STOPWORDS = [
    'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'en',
    'por', 'para', 'con', 'a', 'y', 'o', 'u', 'que', 'como', 'donde', 'cuando',
    'mi', 'mis', 'tu', 'tus', 'su', 'sus', 'me', 'te', 'se', 'nos', 'os', 'le',
    'les', 'tengo', 'quiero', 'necesito', 'hacer', 'puedo', 'debo', 'darme', 'dar',
    'pedir', 'solicitar', 'tramitar', 'sacar', 'sobre', 'esta', 'este', 'esto',
    'algo', 'mas', 'sin', 'muy', 'hay', 'soy', 'estoy', 'una', 'uno', 'todo', 'toda',
]

# Diccionario de intenciones y sinónimos en lenguaje cotidiano
INTENTS_MAP = {
    'fianza': ['reclamar-fianza-casero'],
    'casero': ['reclamar-fianza-casero'],
    'arrendador': ['reclamar-fianza-casero'],
    'alquiler': ['reclamar-fianza-casero'],
    'inquilino': ['reclamar-fianza-casero'],
    'llaves': ['reclamar-fianza-casero'],
    'dueno': ['reclamar-fianza-casero'],
    'lau': ['reclamar-fianza-casero'],
    'luz': ['baja-suministro'],
    'gas': ['baja-suministro'],
    'telefono': ['baja-suministro'],
    'telefonia': ['baja-suministro'],
    'telefonica': ['baja-suministro'],
    'fibra': ['baja-suministro'],
    'router': ['baja-suministro'],
    'movistar': ['baja-suministro'],
    'vodafone': ['baja-suministro'],
    'orange': ['baja-suministro'],
    'masmovil': ['baja-suministro'],
    'digi': ['baja-suministro'],
    'iberdrola': ['baja-suministro'],
    'endesa': ['baja-suministro'],
    'naturgy': ['baja-suministro'],
    'suministro': ['baja-suministro'],
    'suministros': ['baja-suministro'],
    'permanencia': ['baja-suministro'],
    'dni': ['renovar-dni'],
    'carnet': ['renovar-dni', 'transferencia-vehiculo-dgt'],
    'identidad': ['renovar-dni'],
    'caducado': ['renovar-dni'],
    'policia': ['renovar-dni', 'cita-previa-extranjeria'],
    'comisaria': ['renovar-dni'],
    'consumo': ['reclamar-compra-consumo'],
    'defectuoso': ['reclamar-compra-consumo'],
    'defectuosa': ['reclamar-compra-consumo'],
    'averiado': ['reclamar-compra-consumo'],
    'roto': ['reclamar-compra-consumo'],
    'rota': ['reclamar-compra-consumo'],
    'garantia': ['reclamar-compra-consumo'],
    'devolucion': ['reclamar-compra-consumo', 'reclamar-fianza-casero'],
    'reembolso': ['reclamar-compra-consumo'],
    'omic': ['reclamar-compra-consumo'],
    'tienda': ['reclamar-compra-consumo'],
    'padron': ['empadronarse'],
    'empadronar': ['empadronarse'],
    'empadronarme': ['empadronarse'],
    'empadronarse': ['empadronarse'],
    'empadronamiento': ['empadronarse'],
    'volante': ['empadronarse'],
    'ayuntamiento': ['empadronarse'],
    'mudanza': ['empadronarse'],
    'nie': ['cita-previa-extranjeria'],
    'tie': ['cita-previa-extranjeria'],
    'huellas': ['cita-previa-extranjeria'],
    'extranjeria': ['cita-previa-extranjeria'],
    'residencia': ['cita-previa-extranjeria'],
    'papeles': ['cita-previa-extranjeria'],
    'icpplus': ['cita-previa-extranjeria'],
    'paro': ['prestacion-desempleo-sepe'],
    'desempleo': ['prestacion-desempleo-sepe'],
    'sepe': ['prestacion-desempleo-sepe'],
    'inem': ['prestacion-desempleo-sepe'],
    'despido': ['prestacion-desempleo-sepe'],
    'finiquito': ['prestacion-desempleo-sepe'],
    'subsidio': ['prestacion-desempleo-sepe'],
    'darde': ['prestacion-desempleo-sepe'],
    'gimnasio': ['cancelar-gimnasio'],
    'gym': ['cancelar-gimnasio'],
    'fitness': ['cancelar-gimnasio'],
    'cuota': ['cancelar-gimnasio'],
    'coche': ['transferencia-vehiculo-dgt'],
    'moto': ['transferencia-vehiculo-dgt'],
    'vehiculo': ['transferencia-vehiculo-dgt'],
    'dgt': ['transferencia-vehiculo-dgt'],
    'transferencia': ['transferencia-vehiculo-dgt'],
    'transferir': ['transferencia-vehiculo-dgt'],
    'titularidad': ['transferencia-vehiculo-dgt'],
    'compraventa': ['transferencia-vehiculo-dgt'],
    'itp': ['transferencia-vehiculo-dgt'],
    'herencia': ['herencia-sucesiones'],
    'heredar': ['herencia-sucesiones'],
    'sucesiones': ['herencia-sucesiones'],
    'fallecimiento': ['herencia-sucesiones'],
    'fallecido': ['herencia-sucesiones'],
    'fallecida': ['herencia-sucesiones'],
    'defuncion': ['herencia-sucesiones'],
    'testamento': ['herencia-sucesiones'],
    'notario': ['herencia-sucesiones'],
    'notaria': ['herencia-sucesiones'],
    'muerte': ['herencia-sucesiones'],
    'renta': ['declaracion-renta-irpf'],
    'irpf': ['declaracion-renta-irpf'],
    'hacienda': ['declaracion-renta-irpf'],
    'aeat': ['declaracion-renta-irpf'],
    'borrador': ['declaracion-renta-irpf'],
    'pagadores': ['declaracion-renta-irpf'],
    'declaracion': ['declaracion-renta-irpf'],
    'laboral': ['vida-laboral-tgss'],
    'cotizados': ['vida-laboral-tgss'],
    'cotizacion': ['vida-laboral-tgss'],
    'importass': ['vida-laboral-tgss'],
    'tgss': ['vida-laboral-tgss'],
    'naf': ['vida-laboral-tgss'],
}

# Raíces léxicas ponderadas: [prefijo, tramite_id, peso]
STEM_MAPPINGS = [
    ['empadron', 'empadronarse', 60],
    ['padron', 'empadronarse', 50],
    ['fianz', 'reclamar-fianza-casero', 60],
    ['caser', 'reclamar-fianza-casero', 50],
    ['arrend', 'reclamar-fianza-casero', 40],
    ['desemple', 'prestacion-desempleo-sepe', 60],
    ['sepe', 'prestacion-desempleo-sepe', 50],
    ['gimnas', 'cancelar-gimnasio', 60],
    ['extranjer', 'cita-previa-extranjeria', 60],
    ['garant', 'reclamar-compra-consumo', 50],
    ['defect', 'reclamar-compra-consumo', 50],
    ['averi', 'reclamar-compra-consumo', 50],
    ['suministr', 'baja-suministro', 50],
    ['telefon', 'baja-suministro', 40],
    ['herenc', 'herencia-sucesiones', 60],
    ['sucesi', 'herencia-sucesiones', 55],
    ['fallec', 'herencia-sucesiones', 55],
    ['testament', 'herencia-sucesiones', 50],
    ['defunc', 'herencia-sucesiones', 50],
    ['transfer', 'transferencia-vehiculo-dgt', 55],
    ['vehicul', 'transferencia-vehiculo-dgt', 50],
    ['compravent', 'transferencia-vehiculo-dgt', 45],
    ['tribut', 'declaracion-renta-irpf', 40],
    ['declaracion', 'declaracion-renta-irpf', 45],
    ['cotiz', 'vida-laboral-tgss', 50],
]


def normalize_text(text):
    """Normaliza una cadena: minúsculas, sin acentos, sin signos de puntuación."""
    if not text or not isinstance(text, str):
        return ""
    text = text.lower()
    text = unicodedata.normalize('NFKD', text).encode('ASCII', 'ignore').decode('utf-8')
    text = re.sub(r'[^a-z0-9\s]', ' ', text)
    return ' '.join(text.split())


def token_or_phrase_score(norm_query, tokens, keywords):
    """
    Calcula la puntuación de coincidencia usando límites de palabra reales
    para evitar falsos positivos (p. ej. 'tio' dentro de 'gestion').
    """
    score = 0
    padded_q = f" {norm_query} "
    for kw in keywords:
        norm_kw = normalize_text(kw)
        if not norm_kw:
            continue
        parts = norm_kw.split()
        if len(parts) == 1:
            part = parts[0]
            # Coincidencia exacta de palabra
            if f" {part} " in padded_q:
                score += 32
            # Coincidencia por prefijo para raíces de >= 5 caracteres
            elif len(part) >= 5 and any(tok.startswith(part) for tok in tokens):
                score += 22
        else:
            if f" {norm_kw} " in padded_q:
                score += 42
            elif all(
                (f" {p} " in padded_q) or (len(p) >= 5 and any(t.startswith(p) for t in tokens))
                for p in parts
            ):
                score += 24
    return score
