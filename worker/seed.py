#!/usr/bin/env python3
"""Generate 2,000 synthetic talent rows for the local D1 load test."""
import random, uuid, sys

n = int(sys.argv[1]) if len(sys.argv) > 1 else 2000
random.seed(7)
cities = ['cairo', 'giza', 'alex', 'hurghada', 'luxor', 'aswan', 'tanta', 'mansoura']
types = ['model', 'actor', 'face', 'performer']
langs = ['ar', 'en', 'fr', 'de']
works = ['fashion', 'ad', 'film', 'series']
rows = []
for i in range(n):
    uid = 't_' + uuid.uuid4().hex[:20]
    ref = 'T-%05d' % (i + 1000)
    slug = 'load-%05d' % i
    name = 'Load %05d' % i
    t = random.choice(types)
    grade = random.choice([1, 2, 3])
    city = random.choice(cities)
    h = random.randint(160, 195)
    chest = random.randint(78, 104)
    waist = random.randint(56, 86)
    hips = random.randint(84, 104)
    shoe = random.randint(36, 46)
    size = random.choice(['34', '36', '38', '48', '50'])
    lg = ','.join(random.sample(langs, random.randint(1, 3)))
    wk = ','.join(random.sample(works, random.randint(1, 3)))
    status = random.choices(['accepted', 'pending', 'rejected'], [0.8, 0.15, 0.05])[0]
    rows.append(
        "INSERT INTO talent (id,user_id,ref,slug,name,type,grade,city,country,height_cm,chest_cm,waist_cm,hips_cm,"
        "shoe_eu,size_label,langs,work_types,status,verified_at,measured_at,created_at,updated_at) VALUES "
        "('%s',NULL,'%s','%s','%s','%s',%d,'%s','EG',%d,%d,%d,%d,%d,'%s','%s','%s','%s','2026-11-01','2026-11-01',"
        "'2026-11-01T00:00:00Z','2026-11-01T00:00:00Z');" % (
            uid, ref, slug, name, t, grade, city, h, chest, waist, hips, shoe, size, lg, wk, status))

print('PRAGMA foreign_keys = OFF;')
print('\n'.join(rows))
print('SELECT COUNT(*) AS seeded FROM talent;')
