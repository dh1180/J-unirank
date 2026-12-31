# J-unirank SEO 및 네이버·구글 검색 최적화 기준

## 적용 항목 (K-unirank SEO 구조 기준)

- **고유 제목·설명·키워드(4개 국어)**: 홈, 대학 목록, 편차치 순위, 유학생 전형, 내 점수, 대학군, 설립 법인, 공시 지표 11종, 선호도 순위, 대학 투표, 대학 상세, 대학 입시결과, 모집단위 상세 모두 `ko`/`ja`/`en`/`zh` 고유 메타데이터를 제공합니다.
- **네이버 80자 스니펫 제한**: 한국어 `<meta name="description">`, `og:description`, `twitter:description` 모두 80자 이하로 일관 관리합니다(영어 160자, 일본어·중국어 120자).
- **1200×630 브랜디드 OG 카드**: `static/og-j-unirank.png`를 생성하고 `og:image:width/height/type/alt`, `og:locale:alternate`, `twitter:card=summary_large_image`를 적용합니다.
- **다중 Schema.org JSON-LD**: `WebSite`(+ `SearchAction`), `Organization`, `FAQPage`(홈 가시적 FAQ와 동기화), `CollegeOrUniversity`(+ 주소·로고·공식 URL), `BreadcrumbList`, `Dataset`(대학 입시결과·유학생 전형), `ItemList`(순위·목록·지표·대학군), `WebApplication`(내 점수·VS 투표)을 제공합니다.
- **풍부한 SSR 폴백 HTML**: 모든 공개 라우트(`_render`, `_page`)가 크롤러 1차 HTML 응답에 실제 대학·입결·지표·대학군·법인 데이터와 내부 링크를 포함합니다.
- **크롤링·색인 제어**: 정식 공개 페이지는 `index,follow,max-snippet:-1,max-image-preview:large,max-video-preview:-1`, 쿼리 필터 URL은 `noindex,follow`, 비공개 경로(`/mypage/`, `/login/`, `/register/`, `/admin/`, `/ai/`, `/result/`)는 `noindex,nofollow`로 제어합니다. Googlebot JS 렌더링을 위해 `robots.txt`에서 공개 읽기 API(`/api/catalog`, `/api/universities/`, `/api/logos/` 등)를 허용하되 모든 `/api/*` 응답에 `X-Robots-Tag: noindex, nofollow` 헤더를 부여하고, `static/app.js`는 API 차단 시에도 `.catalog-fallback` SSR 본문을 보존합니다.
- **검색·AI 탐색 파일**: `robots.txt`(주요 봇 명시·비공개 경로 차단·공개 읽기 API 허용), `sitemap.xml`(`lastmod`, `changefreq`, `priority`, 상호 `xhtml:link hreflang`), `sitemap-units.xml`(점수 공개 및 주요 대학 모집단위 13,000+건 전용 사이트맵), `static/llms.txt`, `static/manifest.webmanifest`, `static/ads.txt`, 네이버 소유 확인 파일(`static/naverff0b585565d5d3f24df9657d403b7125.html`)을 제공합니다.
