#!/usr/bin/env bash
# Build and verify the current checkout. Never pull, replace other services or remove volumes.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
export JU_TUNNEL_NETWORK="${JU_TUNNEL_NETWORK:-econorank_default}"
export DOCKER_BUILDKIT=1
unset DOCKER_DEFAULT_PLATFORM
service=j-unirank-web
compose=(docker compose -p j-unirank-pi -f compose.pi.yaml)
fail() { printf '%s\n' "$*" >&2; exit 1; }

command -v docker >/dev/null || fail 'Docker Engine과 Docker Compose v2가 필요합니다.'
docker compose version >/dev/null || fail 'docker compose version을 확인하세요.'
arch=$(docker info --format '{{.OSType}}/{{.Architecture}}') || fail 'Docker 데몬과 실행 권한을 확인하세요.'
case "$arch" in
  linux/aarch64|linux/arm64|linux/x86_64|linux/amd64) ;;
  *) fail "64비트 Linux Docker가 필요합니다. 현재 $arch" ;;
esac
docker network inspect "$JU_TUNNEL_NETWORK" --format '{{.Name}}' >/dev/null ||
  fail "터널 네트워크 $JU_TUNNEL_NETWORK 를 찾지 못했습니다. docker network ls로 확인하세요."
umask 077
if [[ ! -e .env.pi ]]; then
  (set -C; : >.env.pi)
fi
[[ -f .env.pi && ! -L .env.pi ]] || fail '.env.pi는 일반 파일이어야 합니다.'
chmod 600 .env.pi
"${compose[@]}" config --quiet
"${compose[@]}" build "$service"
if ! "${compose[@]}" up -d --no-build --wait --wait-timeout 210 "$service"; then
  "${compose[@]}" ps --all "$service" >&2 || true
  fail '기동 실패. docker compose -p j-unirank-pi -f compose.pi.yaml logs --tail 60 j-unirank-web 로 확인하세요.'
fi
container=$("${compose[@]}" ps -q "$service")
image=$(docker inspect --format '{{.Image}}' "$container")
# Resolve Docker DNS from a separate client, without exposing a host port or
# giving this temporary probe access to account data or environment secrets.
docker run --rm -i --read-only --cap-drop ALL --user web \
  --network "$JU_TUNNEL_NETWORK" --entrypoint python "$image" - --internal <scripts/check_pi.py
printf 'Pi 내부 점검 완료. 외부 HTTPS 점검은 도메인 연결 후 python3 scripts/check_pi.py 로 실행하세요.\n'
