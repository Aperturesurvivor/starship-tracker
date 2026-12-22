"""Bakes OpenStreetMap outlines near Starbase into src/map-data.json.
Usage: python3 tools/bake-map.py overpass.json
Coordinates are metres in the scene frame: [east, south] of the Pad 2 mount."""
import json, math, sys
LAT, LON = 25.9967 + 6.75 / 110800, -97.1555 - 253.6 / (111320 * math.cos(math.radians(25.9967)))
KX = 111320 * math.cos(math.radians(LAT)); KY = 110800
def xy(q): return ((q['lon'] - LON) * KX, -(q['lat'] - LAT) * KY)
def simplify(p, eps):
    if len(p) < 3: return p
    a, b = p[0], p[-1]; dx, dy = b[0]-a[0], b[1]-a[1]; L = math.hypot(dx, dy)
    best, k = 0, 0
    for i in range(1, len(p)-1):
        q = p[i]; d = abs((q[0]-a[0])*dy-(q[1]-a[1])*dx)/L if L > 1e-6 else math.hypot(q[0]-a[0], q[1]-a[1])
        if d > best: best, k = d, i
    if best < eps: return [a, b]
    return simplify(p[:k+1], eps)[:-1] + simplify(p[k:], eps)
def rings(parts):
    parts = [p[:] for p in parts if len(p) > 1]; out = []
    while parts:
        r = parts.pop()
        while math.dist(r[0], r[-1]) > .5:
            for i, s in enumerate(parts):
                if math.dist(s[0], r[-1]) < .5: r += s[1:]; parts.pop(i); break
                if math.dist(s[-1], r[-1]) < .5: r += s[::-1][1:]; parts.pop(i); break
            else: break
        out.append(r)
    return out
KIND = {'scrub':'scrub','grassland':'scrub','water':'water','sand':'sand','beach':'sand','mud':'flat'}
out = {'scrub':[], 'water':[], 'sand':[], 'flat':[], 'marsh':[], 'road':[], 'track':[], 'stream':[], 'river':[], 'coast':[]}
def put(k, rs, closed=True):
    v = []
    for r in rs:
        near = min(math.hypot(*p) for p in r); s = simplify(r, 1.2 if near < 1200 else 5)
        if len(s) > (3 if closed else 1): v.append([int(round(c)) for p in s for c in p])
    if v: out[k].append(v)
for e in json.load(open(sys.argv[1]))['elements']:
    t = e['tags']; n = t.get('natural'); k = KIND.get(n)
    if n == 'wetland': k = 'marsh' if t.get('wetland') == 'saltmarsh' else 'flat'
    if e['type'] == 'relation':
        if k: put(k, rings([[xy(q) for q in m['geometry']] for m in e['members'] if m.get('geometry')]))
        continue
    g = [xy(q) for q in e.get('geometry', [])]
    if not g: continue
    if n == 'coastline': put('coast', [g], False)
    elif k: put(k, [g])
    elif t.get('waterway') in ('river', 'stream'): put(t['waterway'], [g], False)
    elif 'highway' in t: put('track' if t['highway'] == 'track' else 'road', [g], False)
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
print({k: (len(v), sum(len(r)//2 for x in v for r in x)) for k, v in out.items()})
