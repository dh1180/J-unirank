#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ "${1:-}" = "--spark" ]; then
  docker compose --profile batch build spark
  docker compose --profile batch run --rm spark
fi
docker compose up -d --build --force-recreate web
probe() {
  for i in $(seq 1 50); do
    if docker compose exec -T web python -c 'import urllib.request; print(urllib.request.urlopen("http://127.0.0.1:8000/api/health").read().decode())' 2>/dev/null; then return 0; fi
    sleep 1
  done
  docker compose logs --tail 30 web
  exit 1
}
probe
docker compose exec -T web python - <<'PY'
import urllib.request,json
for k in (1, 20, 100):
    d=json.load(urllib.request.urlopen('http://127.0.0.1:8000/api/experiment?limit='+str(k)))
    assert d['same'] and d['index_rows']==k
    print("Top",k,"|", {key:v for key,v in d.items() if key!="top"})
PY
docker compose restart web
probe
echo 'http://127.0.0.1:8000/'
