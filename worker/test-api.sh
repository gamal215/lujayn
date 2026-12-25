#!/usr/bin/env bash
B=http://localhost:8787
echo "-- signup"
curl -s -o /tmp/su.json -w '%{http_code}\n' -X POST $B/api/auth/signup -H 'content-type: application/json' \
  -d '{"email":"talent@example.com","password":"correct-horse-battery","role":"talent"}'
cat /tmp/su.json; echo

echo "-- signup weak password (should be 400 invalid/password)"
curl -s -o /tmp/su2.json -w '%{http_code}\n' -X POST $B/api/auth/signup -H 'content-type: application/json' \
  -d '{"email":"x@example.com","password":"short","role":"talent"}'
cat /tmp/su2.json; echo

echo "-- signup bad role (should be 400)"
curl -s -o /tmp/su3.json -w '%{http_code}\n' -X POST $B/api/auth/signup -H 'content-type: application/json' \
  -d '{"email":"y@example.com","password":"correct-horse-battery","role":"admin"}'
cat /tmp/su3.json; echo

echo "-- login wrong password (should be 401)"
curl -s -o /tmp/l0.json -w '%{http_code}\n' -X POST $B/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"talent@example.com","password":"wrong-password-here"}'
cat /tmp/l0.json; echo

echo "-- login right password (should be 200 + cookie)"
curl -s -c /tmp/cookies.txt -o /tmp/l1.json -w '%{http_code}\n' -X POST $B/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"talent@example.com","password":"correct-horse-battery"}'
cat /tmp/l1.json; echo
grep -c talaa_session /tmp/cookies.txt

echo "-- me with cookie"
curl -s -b /tmp/cookies.txt -o /tmp/me.json -w '%{http_code}\n' $B/api/me; cat /tmp/me.json; echo

echo "-- me without cookie (should be 401)"
curl -s -o /tmp/me2.json -w '%{http_code}\n' $B/api/me; cat /tmp/me2.json; echo

echo "-- create talent without auth (should be 401)"
curl -s -o /tmp/t0.json -w '%{http_code}\n' -X POST $B/api/talent -H 'content-type: application/json' -d '{"name":"x","type":"model","city":"cairo","height_cm":176}'
cat /tmp/t0.json; echo

echo "-- create talent with auth"
curl -s -b /tmp/cookies.txt -o /tmp/t1.json -w '%{http_code}\n' -X POST $B/api/talent -H 'content-type: application/json' \
  -d '{"name":"Nour H","type":"model","city":"cairo","height_cm":176,"chest_cm":86,"waist_cm":62,"hips_cm":90,"langs":"ar en","work_types":"fashion ad"}'
cat /tmp/t1.json; echo

echo "-- create talent invalid height (should be 400 invalid/height_cm)"
curl -s -b /tmp/cookies.txt -o /tmp/t2.json -w '%{http_code}\n' -X POST $B/api/talent -H 'content-type: application/json' \
  -d '{"name":"Bad Height","type":"model","city":"cairo","height_cm":999}'
cat /tmp/t2.json; echo

echo "-- admin queue as talent (should be 403)"
curl -s -b /tmp/cookies.txt -o /tmp/a0.json -w '%{http_code}\n' $B/api/admin/queue; cat /tmp/a0.json; echo

echo "-- brief without auth"
curl -s -o /tmp/b1.json -w '%{http_code}\n' -X POST $B/api/briefs -H 'content-type: application/json' \
  -d '{"brand_name":"Test House","contact":"brand@example.com","kind":"campaign","brief_text":"Two women, 176-180, Cairo, 8-10 Jan, one year Egypt social."}'
cat /tmp/b1.json; echo

echo "-- brief too short (should be 400)"
curl -s -o /tmp/b2.json -w '%{http_code}\n' -X POST $B/api/briefs -H 'content-type: application/json' \
  -d '{"brand_name":"Test House","contact":"brand@example.com","kind":"campaign","brief_text":"short"}'
cat /tmp/b2.json; echo

echo "-- login rate limit: 7 bad attempts"
for i in 1 2 3 4 5 6 7; do
  code=$(curl -s -o /dev/null -w '%{http_code}' -X POST $B/api/auth/login -H 'content-type: application/json' \
    -d '{"email":"ratelimit@example.com","password":"wrong-password-here"}')
  printf '%s ' "$code"
done
echo
