# J-unirank 라즈베리파이 배포

64비트 Raspberry Pi OS에서 Docker Engine과 Docker Compose v2를 사용합니다. 기존 Cloudflare Tunnel의 `cloudflared` 컨테이너가 연결된 Docker 네트워크가 필요합니다. 앱은 외부 포트를 열지 않고 이 네트워크에서 `http://j-unirank-web:8000`으로 응답합니다.

## 1. Pi에서 시작하기

최초 설치 시 아래 명령을 실행합니다. 이미 해당 경로를 사용 중이면 기존 내용을 확인하고 별도 디렉터리를 선택합니다.

```sh
git clone --depth 1 --branch deploy/pi https://github.com/dh1180/J-unirank.git "$HOME/j-unirank" &&
cd "$HOME/j-unirank" && bash scripts/deploy-pi.sh
```

스크립트는 Docker 아키텍처와 네트워크를 확인하고 웹 이미지만 빌드합니다. 프로젝트 이름은 `j-unirank-pi`입니다. 기동 후 임시 컨테이너가 같은 네트워크에서 홈, 데이터, 검색 엔진용 주소, www 리디렉션을 점검합니다. Pi 재부팅 시 Docker가 서버를 다시 시작합니다. 수동으로 중지한 경우에는 시작 명령을 다시 실행합니다.

- 기본 네트워크는 `econorank_default`입니다. 터널 컨테이너의 네트워크가 다르면 `docker network ls`로 확인하고 `JU_TUNNEL_NETWORK=네트워크이름 bash scripts/deploy-pi.sh`로 실행합니다. 이후에도 같은 값을 사용합니다.
- `JU_CLOUDFLARE_TUNNEL=1`은 Cloudflare만 외부 트래픽을 전달하는 신뢰된 네트워크에서 사용합니다. 이 설정은 방문자별 요청 제한에 `CF-Connecting-IP`를 사용합니다. 포트 공개나 공유기 포트 포워딩이 필요하지 않습니다.
- **접속 언어**는 `/ja/`, `/en/`, `/zh/` 등 주소에 지정한 언어를 우선합니다. 언어가 없는 주소는 방문자가 선택한 언어, Cloudflare의 `CF-IPCountry`, 브라우저의 언어 우선순위, 한국어 순서로 결정합니다. 한국은 한국어, 일본은 일본어, 중국·홍콩·마카오·대만·싱가포르는 중국어, 미국·영국·캐나다·호주·뉴질랜드·아일랜드·인도·필리핀은 영어를 사용합니다. 그 밖의 지역은 브라우저 설정을 따릅니다.
- 수동 선택은 모바일 메뉴와 페이지 하단에서 할 수 있습니다. 직접 고른 언어만 쿠키와 브라우저에 저장합니다. 페이지 하단에서 **자동 (접속 국가)**을 고르면 저장한 언어가 삭제됩니다. 접속 국가별로 내용이 달라지는 HTML은 공유 캐시에서 제외하세요. 검색 로봇에는 주소에 지정된 언어를 제공하며, 언어가 없는 주소에서는 한국어를 제공합니다.
- 회원과 투표는 전용 볼륨 `j-unirank-pi_state`의 `/db/community.sqlite3`에 보관합니다. 처음 설치하면 빈 회원 DB로 시작합니다. 기존 Railway 데이터를 가져오려면 공개 전에 SQLite 백업을 별도로 이관하세요. `down -v` 명령은 데이터를 지울 수 있습니다.
- 첫 실행에서 권한 600으로 만드는 `.env.pi`에는 필요한 경우에만 [선택 환경 변수](../README.md)를 설정합니다. 소셜 로그인을 사용한다면 제공자별 콜백 URL은 `https://j-unirank.com/api/account/oauth/google/callback` 및 `https://j-unirank.com/api/account/oauth/kakao/callback`입니다. 시크릿과 백업 파일을 저장소에 올리지 마세요.

## 2. 도메인과 HTTPS

1. [Cloudflare](https://dash.cloudflare.com/)에서 터널이 속한 계정에 `j-unirank.com`을 추가하고 Free 플랜을 선택합니다. 사용 중인 DNS 레코드가 있으면 메일용 MX·TXT 등 필요한 레코드가 옮겨졌는지 확인합니다. 기존 DNSSEC가 설정돼 있다면 네임서버 변경 전 등록처에서 기존 DS를 해제합니다.
2. [My가비아](https://my.gabia.com/)의 도메인 통합 관리툴에서 `j-unirank.com`을 선택하고 네임서버 설정을 엽니다. Cloudflare에서 **이 도메인에 할당한 두 이름**으로 기존 목록을 교체하고 인증 후 저장합니다.
3. Cloudflare에서 도메인이 Active가 되면 **Networking → Tunnels**에서 Pi의 기존 터널을 엽니다. **Routes → Add route → Published application**을 선택합니다. 아래 두 경로를 추가하고 기존 서비스 항목을 유지합니다. 같은 호스트에 주차용 A·AAAA·CNAME 레코드가 있으면 충돌 여부를 먼저 확인합니다.

| 공개 주소 | Subdomain | Domain | Type | URL |
|---|---|---|---|---|
| https://j-unirank.com/ | 비움 | j-unirank.com | HTTP | j-unirank-web:8000 |
| https://www.j-unirank.com/ | www | j-unirank.com | HTTP | j-unirank-web:8000 |

Path와 HTTP Host Header는 비워 둡니다. 터널 대시보드에서 경로를 만들면 DNS 레코드도 자동 생성됩니다. API로 경로를 만든 경우에는 별도로 두 호스트의 프록시된 CNAME이 해당 터널을 가리켜야 합니다.

4. **SSL/TLS → Edge Certificates**에서 Universal SSL 인증서가 활성화되었는지 확인합니다. 이 도메인에서 HTTPS를 사용하는 호스트만 운영할 때 **Always Use HTTPS**를 켭니다. 사이트에서 www 요청을 기본 주소로 308 리디렉션합니다.
5. 아래 명령은 실제 외부 주소에 접속해 인증서와 응답 코드, 페이지 내용, 검색 조건을 포함한 이동 경로를 확인합니다.

```sh
cd "$HOME/j-unirank" && python3 scripts/check_pi.py
```

## 3. 업데이트와 중지

```sh
cd "$HOME/j-unirank"
git pull --ff-only && bash scripts/deploy-pi.sh
docker compose -p j-unirank-pi -f compose.pi.yaml ps
docker compose -p j-unirank-pi -f compose.pi.yaml logs --tail 60 j-unirank-web
```

중지할 때만 아래 명령을 사용합니다. 다른 서비스 및 회원 볼륨은 유지됩니다.

```sh
docker compose -p j-unirank-pi -f compose.pi.yaml stop j-unirank-web
```

내부 점검 성공 후 외부에서 502가 발생하면 터널 컨테이너와 앱의 네트워크가 같은지, 서비스 URL의 프로토콜이 HTTP인지 확인합니다. 터널의 `localhost`는 터널 컨테이너 자체를 가리킵니다.

[Cloudflare 네임서버 설정](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/) · [터널 경로 추가](https://developers.cloudflare.com/cloudflare-one/networks/routes/add-routes/) · [가비아 관리 안내](https://customer.gabia.com/faq/detail/960/2340)
