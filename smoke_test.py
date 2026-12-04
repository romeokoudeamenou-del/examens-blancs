#!/usr/bin/env python3
"""Test de fumée d'Examens Blancs : démarre le serveur et vérifie l'API (sans dépendance externe).
Usage : python3 smoke_test.py <classpath> [port]"""
import json, os, shutil, subprocess, sys, tempfile, time, urllib.request, urllib.error

cp = sys.argv[1]; port = int(sys.argv[2]) if len(sys.argv) > 2 else 8790
base = f'http://localhost:{port}'
data = tempfile.mkdtemp(prefix='eb-')
fails = []

def check(label, cond):
    print(('OK   ' if cond else 'ÉCHEC'), label)
    if not cond: fails.append(label)

def call(path, method='GET', body=None, headers=None):
    h = {'X-App': 'examens'}; h.update(headers or {})
    req = urllib.request.Request(base + path, data=body.encode() if isinstance(body, str) else body, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=10) as r: return r.status, r.read(), r.headers
    except urllib.error.HTTPError as e: return e.code, e.read(), e.headers

def start():
    p = subprocess.Popen(['java', '-cp', cp, 'app.examens.Main', '--headless', '--no-browser', f'--port={port}', f'--data={data}'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(40):
        try:
            if call('/api/ping')[0] == 200: return p
        except Exception: time.sleep(0.25)
    p.kill(); raise SystemExit('Le serveur ne démarre pas')

p = start()
try:
    s, b, _ = call('/'); check('page d’accueil servie', s == 200 and b'<html' in b.lower())
    for f in ('app.js', 'style.css', 'icon.png'): check('ressource ' + f, call('/' + f)[0] == 200)
    try: urllib.request.urlopen(urllib.request.Request(base + '/api/state', data=b'{}', method='PUT'), timeout=5); denied = False
    except urllib.error.HTTPError as e: denied = e.code == 403
    check('PUT sans X-App refusé (403)', denied)
    s, _, h = call('/api/state'); check('état vide au départ (204)', s == 204)
    st = {'v': 2, 'cfg': {}, 'students': [{'id': str(i), 'nom': 'E%d' % i} for i in range(8)]}
    s, b, _ = call('/api/state', 'PUT', json.dumps(st)); rev = json.loads(b)['rev']; check('PUT état', s == 200 and rev >= 2)
    s, b, h = call('/api/state'); check('GET état identique', s == 200 and json.loads(b) == st)
    check('PUT périmé refusé (409)', call('/api/state', 'PUT', json.dumps(st), {'X-Base-Rev': str(rev - 1)})[0] == 409)
    check('PUT à jour accepté', call('/api/state', 'PUT', json.dumps(st), {'X-Base-Rev': str(rev)})[0] == 200)
    check('JSON invalide refusé (400)', call('/api/state', 'PUT', '{pas du json')[0] == 400)
    st['students'] = st['students'][:1]; call('/api/state', 'PUT', json.dumps(st))
    names = os.listdir(os.path.join(data, 'backups'))
    check('sauvegarde de sécurité avant forte baisse', any(n.startswith('avant-reduction-') for n in names))
    s, b, _ = call('/api/backups/create', 'POST'); check('sauvegarde manuelle', s == 200)
    ext = os.path.join(data, 'ext')
    check('dossier externe défini', call('/api/settings', 'PUT', json.dumps({'externalDir': ext}))[0] == 200)
    check('copie externe', call('/api/backups/external', 'POST')[0] == 200 and any(f.endswith('.json') for f in os.listdir(ext)))
    check('journal client', call('/api/log', 'POST', 'test')[0] == 200)
    rows = json.dumps({'sheet': 'T', 'rows': [['Nom', 'Classe'], ['Awa', '3e A']]})
    s, x, _ = call('/api/export/xlsx', 'POST', rows, {'Content-Type': 'application/json'}); check('export xlsx (zip)', s == 200 and x[:2] == b'PK')
    s, b, _ = call('/api/import', 'POST', x, {'X-Filename': 'a.xlsx'}); check('import xlsx (aller-retour)', s == 200 and json.loads(b)['rows'][1][0] == 'Awa')
    s, b, _ = call('/api/import', 'POST', 'Nom;Prénom\nDupont;Marie\n'.encode('utf-8'), {'X-Filename': 'a.csv'}); check('import csv', s == 200 and json.loads(b)['rows'][1][1] == 'Marie')
finally:
    p.terminate(); p.wait(10)

# Réparation d'un state.json abîmé
open(os.path.join(data, 'state.json'), 'w').write('{"v":2,"stud')
p = start()
try:
    s, b, h = call('/api/state')
    check('fichier abîmé réparé depuis une sauvegarde', s == 200 and h.get('X-Recovered') and json.loads(b).get('v') == 2)
    check('fichier abîmé conservé (corrompu-…)', any(n.startswith('corrompu-') for n in os.listdir(os.path.join(data, 'backups'))))
finally:
    p.terminate(); p.wait(10); shutil.rmtree(data, ignore_errors=True)

print('\n%d échec(s)' % len(fails)); sys.exit(1 if fails else 0)
