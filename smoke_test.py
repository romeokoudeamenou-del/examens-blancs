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
    pdf = json.dumps({'school': 'Test', 'title': 'Classement', 'subtitle': 'x', 'columns': [{'h': 'Rang', 'w': 1, 'a': 'c'}, {'h': 'Élève', 'w': 4, 'a': 'l'}], 'rows': [['1', 'Awa Éric']], 'vals': [15], 'medals': True, 'stats': [['A', '1']], 'podium': [{'n': 'Awa', 'a': '15', 'v': 15, 'r': '1'}]})
    s, x, h = call('/api/export/pdf', 'POST', pdf, {'Content-Type': 'application/json'}); check('export PDF', s == 200 and x[:5] == b'%PDF-' and x.rstrip().endswith(b'%%EOF'))
    # --- mode réseau : comptes et rôles (client distant simulé via l'adresse du poste)
    s, b, _ = call('/api/lan', 'POST', json.dumps({'enabled': True})); lan = json.loads(b); check('mode réseau activé', s == 200 and lan['enabled'])
    time.sleep(1.5)
    check('compte « saisie »', call('/api/users', 'POST', json.dumps({'name': 'prof1', 'role': 'saisie', 'password': 'secret1'}))[0] == 200)
    check('compte « lecture »', call('/api/users', 'POST', json.dumps({'name': 'dir1', 'role': 'lecture', 'password': 'secret2'}))[0] == 200)
    check('mot de passe trop court refusé', call('/api/users', 'POST', json.dumps({'name': 'x1', 'role': 'saisie', 'password': '123'}))[0] == 400)
    urls = json.loads(call('/api/lan')[1])['urls']
    if urls:
        rb = urls[0].rstrip('/')
        def rc(path, method='GET', body=None, cookie=None):
            h = {'X-App': 'examens', 'Content-Type': 'application/json'}
            if cookie: h['Cookie'] = cookie
            rq = urllib.request.Request(rb + path, data=body.encode() if body else None, method=method, headers=h)
            try:
                with urllib.request.urlopen(rq, timeout=10) as r: return r.status, r.read(), r.headers
            except urllib.error.HTTPError as e: return e.code, e.read(), e.headers
        check('distant sans connexion : 401', rc('/api/state')[0] == 401)
        check('mauvais mot de passe : 400', rc('/api/login', 'POST', json.dumps({'name': 'prof1', 'password': 'faux'}))[0] == 400)
        s, _, h = rc('/api/login', 'POST', json.dumps({'name': 'prof1', 'password': 'secret1'})); ck = (h.get('Set-Cookie') or '').split(';')[0]
        check('connexion « saisie »', s == 200 and ck.startswith('eb_session='))
        check('saisie : lecture état', rc('/api/state', cookie=ck)[0] == 200)
        check('saisie : écriture état', rc('/api/state', 'PUT', json.dumps(st), ck)[0] in (200, 409))
        check('saisie : sauvegardes interdites (403)', rc('/api/backups', cookie=ck)[0] == 403)
        check('saisie : arrêt interdit (403)', rc('/api/quit', 'POST', '{}', ck)[0] == 403)
        s, _, h = rc('/api/login', 'POST', json.dumps({'name': 'dir1', 'password': 'secret2'})); ck2 = (h.get('Set-Cookie') or '').split(';')[0]
        check('lecture : écriture refusée (403)', rc('/api/state', 'PUT', json.dumps(st), ck2)[0] == 403)
        check('lecture : lecture ok', rc('/api/state', cookie=ck2)[0] == 200)
        # --- limites de travail : classes et matières
        full = {'v': 2, 'cfg': {'classes': ['3e A', '3e B'], 'lock': 'x', 'cs': {'3e A': 'Mme A', '3e B': 'M. B'}}, 'exams': [{'id': 'e1', 'name': 'E'}], 'cur': 'e1', 'log': [],
                'students': [{'id': 'a1', 'nom': 'Awa', 'classe': '3e A', 'marks': {'e1': {'Français': '10', 'Maths': '11'}}, 'ap': {}, 'det': {}},
                             {'id': 'b1', 'nom': 'Bob', 'classe': '3e B', 'marks': {'e1': {'Français': '5'}}, 'ap': {}, 'det': {}}]}
        call('/api/state', 'PUT', json.dumps(full))
        call('/api/users', 'POST', json.dumps({'name': 'tA', 'role': 'saisie', 'password': 'secret3', 'classes': ['3e A'], 'subjects': ['Français']}))
        s, _, h = rc('/api/login', 'POST', json.dumps({'name': 'tA', 'password': 'secret3'})); ck3 = (h.get('Set-Cookie') or '').split(';')[0]
        s, b, h = rc('/api/state', cookie=ck3); v = json.loads(b)
        check('limité : ne voit que sa classe', [x['id'] for x in v['students']] == ['a1'] and v['cfg']['classes'] == ['3e A'] and '3e B' not in v['cfg']['cs'] and v['cfg']['lock'] == '')
        rev3 = h.get('X-Rev')
        def putv(mod, rev=None):
            w = json.loads(json.dumps(v)); mod(w)
            rq = urllib.request.Request(rb + '/api/state', data=json.dumps(w).encode(), method='PUT', headers={'X-App': 'examens', 'Content-Type': 'application/json', 'Cookie': ck3})
            try:
                with urllib.request.urlopen(rq, timeout=10) as r: return r.status
            except urllib.error.HTTPError as e: return e.code
        def m1(w): w['students'][0]['marks']['e1']['Français'] = '15'
        check('limité : sa matière modifiable', putv(m1) == 200)
        full2 = json.loads(call('/api/state')[1])
        check('limité : autre classe intacte', [x['id'] for x in full2['students']] == ['a1', 'b1'] and full2['students'][1]['marks']['e1']['Français'] == '5' and full2['students'][0]['marks']['e1']['Français'] == '15' and full2['cfg']['lock'] == 'x')
        def m2(w): w['students'][0]['marks']['e1']['Maths'] = '19'
        check('limité : autre matière refusée (403)', putv(m2) == 403)
        def m3(w): w['students'].append({'id': 'z', 'nom': 'Zed', 'classe': '3e B', 'marks': {}, 'ap': {}, 'det': {}})
        check('limité : autre classe refusée (403)', putv(m3) == 403)
        def m4(w): w['cfg']['school'] = 'Piraté'
        check('limité : paramètres refusés (403)', putv(m4) == 403)
        def m5(w): w['students'] = []
        check('limité : suppression refusée (403)', putv(m5) == 403)
        check('suppression de compte', call('/api/users/delete', 'POST', json.dumps({'name': 'prof1'}))[0] == 200 and rc('/api/state', cookie=ck)[0] == 401)
    else: print('(aucune adresse réseau : tests distants ignorés)')
    check('mode réseau désactivé', call('/api/lan', 'POST', json.dumps({'enabled': False}))[0] == 200)
    time.sleep(1.5)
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

# --- Serveur en ligne (--cloud) : connexion toujours exigée, même depuis la machine locale
cdata = tempfile.mkdtemp(prefix='eb-cloud-'); cport = port + 1; cbase = f'http://localhost:{cport}'
env = dict(os.environ, EB_ADMIN_USER='chef', EB_ADMIN_PASSWORD='motdepasse-long')
cp_ = subprocess.Popen(['java', '-cp', cp, 'app.examens.Main', '--cloud', f'--port={cport}', f'--data={cdata}'], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
def cc(path, method='GET', body=None, cookie=None, headers=None):
    h = {'X-App': 'examens', 'Content-Type': 'application/json'}
    if cookie: h['Cookie'] = cookie
    h.update(headers or {})
    rq = urllib.request.Request(cbase + path, data=body.encode() if isinstance(body, str) else body, method=method, headers=h)
    try:
        with urllib.request.urlopen(rq, timeout=10) as r: return r.status, r.read(), r.headers
    except urllib.error.HTTPError as e: return e.code, e.read(), e.headers
try:
    for _ in range(40):
        try:
            if cc('/api/ping')[0] == 200: break
        except Exception: time.sleep(0.25)
    check('cloud : état refusé sans connexion (401), même en local', cc('/api/state')[0] == 401)
    check('cloud : arrêt à distance impossible', cc('/api/quit', 'POST', '{}')[0] in (401, 403))
    check('cloud : mauvais mot de passe refusé', cc('/api/login', 'POST', json.dumps({'name': 'chef', 'password': 'faux'}))[0] == 400)
    s_, _, h_ = cc('/api/login', 'POST', json.dumps({'name': 'chef', 'password': 'motdepasse-long'}), headers={'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '203.0.113.9'})
    ck = (h_.get('Set-Cookie') or '')
    check('cloud : administrateur connecté, cookie Secure derrière HTTPS', s_ == 200 and 'Secure' in ck and 'HttpOnly' in ck)
    ck = ck.split(';')[0]
    check('cloud : en-têtes de sécurité', 'frame-ancestors' in (cc('/', cookie=ck)[2].get('Content-Security-Policy') or '') and cc('/', cookie=ck)[2].get('X-Frame-Options') == 'DENY')
    check('cloud : mot de passe de 6 caractères refusé', cc('/api/users', 'POST', json.dumps({'name': 'prof', 'role': 'saisie', 'password': 'abc123'}), ck)[0] == 400)
    check('cloud : création d’un compte limité', cc('/api/users', 'POST', json.dumps({'name': 'prof', 'role': 'saisie', 'password': 'abcd1234', 'classes': ['3e A'], 'subjects': ['Français']}), ck)[0] == 200)
    check('cloud : écriture admin', cc('/api/state', 'PUT', json.dumps({'v': 2, 'cfg': {}, 'students': []}), ck)[0] == 200)
    check('cloud : paramètres de copie externe indisponibles', cc('/api/settings', 'PUT', json.dumps({'externalDir': '/tmp/x'}), ck)[0] == 400)
    s_, _, h_ = cc('/api/login', 'POST', json.dumps({'name': 'prof', 'password': 'abcd1234'})); pck = (h_.get('Set-Cookie') or '').split(';')[0]
    check('cloud : compte limité interdit de gérer les comptes', cc('/api/users', 'POST', json.dumps({'name': 'x', 'role': 'admin', 'password': 'abcd1234'}), pck)[0] == 403)
finally:
    cp_.terminate(); cp_.wait(10); shutil.rmtree(cdata, ignore_errors=True)

print('\n%d échec(s)' % len(fails)); sys.exit(1 if fails else 0)
