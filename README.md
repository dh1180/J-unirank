# J-unirank

한국어와 일본어로 일본 대학을 검색하고, 일반 입시의 예상 편차치와 외국인 유학생 전형을 구분해 비교하는 웹 서비스입니다. 비회원용이며 검색어와 관심 대학을 서버에 저장하지 않습니다.

日本の大学を日本語・韓国語で検索し、一般選抜の予想偏差値と外国人留学生選抜の情報を別々に比較できます。お気に入り・比較リストはブラウザ内に保存されます。

![J-unirank 순위 화면](docs/ranking.png)

## 실행

기본 구성은 Python 3.12, FastAPI, RocksDB입니다. Docker Compose v2를 설치한 Ubuntu VM에서 저장소 루트를 열고 실행합니다.

```sh
docker compose up -d --build
docker compose ps
curl http://127.0.0.1:8000/api/health
```

- [편차치 순위](http://127.0.0.1:8000/#tab=rank&lang=ko), [留学生入試](http://127.0.0.1:8000/#tab=eju&lang=ja), [API 문서](http://127.0.0.1:8000/docs)
- SSH로 접속할 때는 호스트에서 `ssh -L 18000:127.0.0.1:8000 USER@VM_IP`로 연결하고 http://127.0.0.1:18000/ 을 엽니다. 서버는 VM에 있습니다.
- `docker compose down`으로 종료해도 이름 있는 볼륨은 유지됩니다. `PORT` 기본값은 8000, DB 경로는 `DB_PATH`로 지정합니다. RocksDB의 쓰기 잠금 때문에 같은 경로에는 서버 프로세스 한 개만 실행합니다.
- Docker 없이 실행할 때는 아래의 Python 명령을 사용합니다. 정적 HTML은 데이터 스냅샷을 포함하며 서버 동작을 검증하는 용도로는 쓸 수 없습니다.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python export.py J-unirank.html
python -m uvicorn app:app --host 127.0.0.1 --port 8000
```

## 사용 예

1. 순위에서 도쿄대학, 東大 또는 UTokyo를 검색합니다. 설립 유형과 도도부현을 좁혀도 전국 순위가 유지됩니다.
2. 대학을 누르면 편차치 범위, 단순 평균, 모집단위, 원문과 사진 출처가 열립니다. 하트는 관심 대학이며 비교에는 3개교까지 추가할 수 있습니다.
3. 유학생 전형에서 히토쓰바시 경제 또는 一橋 経済를 검색합니다. 2026년 실제 합격자 최저점과 2027년 출원 조건을 구분해 확인합니다. 성적의 과목, 작문 포함 여부 및 배점도 함께 확인하세요.
4. 유학생 전형 자료가 없으면 미확인으로 표시됩니다. 전형이 없거나 누구나 지원할 수 있다는 의미가 아닙니다. 실제 지원 시 대학이 발표한 해당 연도의 원문을 확인하세요.

## 데이터 기준

- 대학 이름과 소재지는 [문부과학성 학교 코드](https://www.mext.go.jp/b_menu/toukei/mext_01087.html)와 [영문 대학 목록](https://www.mext.go.jp/a_menu/koutou/ichiran/mext_00050.html)을 참고해 2027 모집 표기에 맞췄습니다. 본부 소재지와 실제 강의 캠퍼스는 다를 수 있습니다.
- 편차치는 [河合塾 Kei-Net](https://www.keinet.ne.jp/exam/ranking/)의 2027학년도 학부·학과별 합격 가능성 50% 예상 구간(2026년 11월 기준)을 대학별 통계로 계산했습니다. 774개교 6,678개 모집단위에서 숫자가 있는 모집단위만 대상으로 최솟값, 최댓값, 가중치 없는 평균을 구합니다. 전부 BF인 76개교에는 점수와 순위를 부여하지 않습니다.
- 전국 순위는 J-unirank가 정한 최댓값 내림차순입니다. 최고 편차치가 같으면 1, 1, 3처럼 공동 순위를 매깁니다. 동점 대학의 표시 순서는 하한 내림차순과 일본어 명칭 순입니다. 한 학과의 높은 값이 대학 전체의 상한에 영향을 줍니다. 학교의 교육 수준이나 유학생 합격 확률을 나타내지 않습니다.
- 원 출판물과 학과별 원표를 배포하지 않습니다. 학교별 출처를 연결했습니다. 공용 서비스나 상업적 이용을 계획할 경우 [자료 이용 정책](https://www.keinet.ne.jp/sitepolicy.html)과 필요한 재사용 허가를 먼저 확인하세요.
- 유학생 전형은 `data/admissions.json`에 근거 문서, 페이지, 학부, 연도, 한일 설명을 함께 둡니다. `admitted_min`은 과거 합격자 최저점, `eligibility`는 출원 자격, `screening`은 선발 기준, `guideline`은 비구속적 참고점, `no_fixed_cutoff`는 고정 기준이 없거나 명시되지 않은 경우입니다. 일부 대학은 전형별 점수를 공개하지 않습니다. 과목별 최저점을 더해서 총점 최저점으로 쓰지 않습니다.
- 754개교의 사진은 Wikimedia Commons에서 수집했습니다. [사진별 저작자·원본·라이선스](data/photos.json)를 상세 화면에도 연결합니다. 썸네일은 중앙을 잘라 축소한 WebP이며 원본별 라이선스를 따릅니다. CC BY-SA 파생물은 해당 원본과 동일한 라이선스입니다. 사진이 없는 학교는 교명을 사용합니다. 사진에는 이전 교명이나 이전 캠퍼스가 포함될 수 있습니다.
- 학생 모집요강 등 외부 사이트는 이전, 일시 중단 또는 지역 제한이 있을 수 있습니다. 원문이 열리지 않으면 표시된 문서명과 연도로 대학 입학처를 검색하세요.

[JASSO 도일 전 입학허가 조사](https://www.jasso.go.jp/ryugaku/eju/examinee/prearrival/required_score.html) 자료는 2025년 7~10월 조사에 근거합니다. 입학 연도가 특정되지 않은 경우 화면과 필터에 조사 연도로 구분합니다. 총 73개교 269개 항목 중 실제 합격자 최저점은 히토쓰바시대, 리쓰메이칸대, 류코쿠대의 68개 항목입니다.

## Spark와 RocksDB 실험

```sh
sh demo.sh --spark
```

첫 빌드에는 네트워크 연결이 필요합니다. Spark 로컬 모드와 Java 17 이미지까지 구성하므로 저사양 환경에서는 `sh demo.sh`로 Python 집계 경로를 먼저 확인할 수 있습니다.

1. Spark SQL의 `rank()`로 공개된 숫자가 있는 대학의 전국 순위를 미리 계산합니다. 한 VM의 작은 데이터에 대한 전역 순위 계산으로, 윈도 연산이 한 파티션에서 수행됩니다.
2. 입력 버전과 Python 기준 순위가 모두 일치할 때만 Spark 결과를 적용합니다. `/api/health`의 `engine`으로 확인합니다.
3. RocksDB에 상세 레코드와 작은 순위 레코드를 `uni:{id}`, `rank:{position}`으로 나눠 기록합니다. 같은 데이터로 재시작하면 기존 DB를 엽니다. UI용 묶음 응답은 DB에서 읽어 메모리에 보관합니다.
4. `/api/experiment?limit=20`은 상세 레코드 774건을 읽고 다시 정렬한 결과와 순위 인덱스 앞 20건의 ID 순서를 대조합니다. `same`이 true인지 확인합니다. 두 경로의 레코드 크기와 정렬 비용이 다릅니다. 이 숫자는 애플리케이션이 읽은 행 수입니다. 물리 I/O나 속도 배수로 해석할 수 없습니다.
5. 스크립트는 컨테이너를 재시작하고 `reused`를 다시 표시합니다. 과제 시연 시 본인 VM의 명령과 출력, 실제 웹 화면을 직접 녹화하세요.

| GET | 내용 |
|---|---|
| `/api/health` | 데이터 버전, 엔진, 볼륨 재사용, 자료 수 |
| `/api/catalog` | 검색·필터·비교용 대학 목록 |
| `/api/rankings?limit=20` | 순위 인덱스 앞 1~800개 요청, BF 제외 |
| `/api/universities/{id}` | 대학별 전형과 출처 |
| `/api/thumbs/{id}` | 로컬 캠퍼스 썸네일 |
| `/api/experiment?limit=20` | 1~100개 조회 대조 |

## 테스트 및 갱신

```sh
python -m pip install -r requirements-dev.txt
python -m unittest discover -s tests -v
python -m playwright install chromium
# 서버를 켜둔 상태로 별도 터미널에서 실행
python tests/browser.py
```

- `scripts/aggregate.py`는 PyMuPDF가 설치된 환경에서 로컬 2027학년도 PDF 14개를 다시 집계합니다. `python scripts/aggregate.py /path/to/pdfs`를 사용합니다. 레이아웃과 기준월이 바뀌면 추출기를 재검토하세요. 교명 변경 시 ID, 사진, 전형도 함께 대조합니다.
- `scripts/discover_photos.py`는 사진 후보만 기록합니다. 저작자 및 사진을 검토한 뒤 반영하세요. `scripts/cache_photos.py`는 이미지 사본을 준비하는 선택 도구입니다. 파일명이 일본어 교명인 WebP 썸네일 모음에 `python scripts/pack.py PATH`를 실행하면 로컬 미리보기 묶음을 만듭니다.
- 전형 수와 사진 수를 변경할 때는 테스트 기준도 함께 갱신합니다. 연도별 개정 내용을 검토한 뒤 재빌드하세요. 이 버전은 자동으로 최신 입시 정보를 가져오지 않습니다.
