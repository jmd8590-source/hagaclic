"""Prueba rápida de búsqueda en lenguaje natural para HagaClic."""
from app import search_tramites

TESTS = [
    ('tengo que renovar el DNI', 'renovar-dni'),
    ('quiero darme de baja de la luz', 'baja-suministro'),
    ('el casero no me devuelve la fianza', 'reclamar-fianza-casero'),
    ('cobrar el paro', 'prestacion-desempleo-sepe'),
    ('quitar movistar', 'baja-suministro'),
    ('compra rota', 'reclamar-compra-consumo'),
    ('empadronarme piso', 'empadronarse'),
    ('cita nie', 'cita-previa-extranjeria'),
    ('cancelar gimnasio', 'cancelar-gimnasio'),
    ('transferencia coche usado dgt', 'transferencia-vehiculo-dgt'),
    ('fallecimiento herencia testamento', 'herencia-sucesiones'),
    ('declaracion renta dos pagadores', 'declaracion-renta-irpf'),
    ('descargar vida laboral sms', 'vida-laboral-tgss'),
]

print('=== RESULTADOS DE BÚSQUEDA EN LENGUAJE NATURAL ===')
failed = 0
for query, expected_id in TESTS:
    res = search_tramites(query)
    got_id = res[0]['id'] if res else None
    status = 'OK' if got_id == expected_id else 'FAIL'
    if status == 'FAIL':
        failed += 1
    print(f'[{status}] "{query}" -> {got_id} (esperado: {expected_id})')

if failed:
    raise SystemExit(1)
print(f'Todas las {len(TESTS)} búsquedas pasaron correctamente.')
