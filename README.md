# 웹 이력서와 로컬 Override

`data/resume.yml`이 공통 원본입니다. 기본 렌더러·CSS·이미지·상세 페이지를 공통으로 사용합니다.

```sh
npm ci
npm run build
npm run build -- --variant <name>
npm run pdf -- --variant <name>
npm test
```

기본 빌드는 `dist/`, 기업별 빌드는 `output/<name>/`에 생성됩니다. PDF는 해당 폴더의 `이름_label_이력서.pdf`입니다. 기업별 `index.html`을 직접 열면 상대 경로의 상세 페이지·이미지도 사용할 수 있습니다.

PDF에는 메인 페이지와 **모든 경력·프로젝트 상세 페이지**를 순서대로 포함합니다. 페이지 수를 제한하지 않습니다. 같은 HTML/CSS를 사용하며 PDF 인쇄에 한해 링크 표시, 상세·활동 블록의 페이지 잘림 방지, 이미지 높이 제한을 적용합니다. PDF의 상세/내부 링크는 공개 범용 웹 이력서 URL을 가리킵니다. 따라서 링크를 열면 기업별 문구가 아닌 공개 원본이 보입니다. 기업별 상세는 PDF 자체에 포함됩니다.

PDF 생성에는 Playwright Chromium 또는 설치된 Chrome이 필요합니다. 브라우저가 없다면 `npx playwright install chromium`을 실행하세요. `PDF_BROWSER_PATH`로 브라우저 실행 파일을 지정할 수도 있습니다. 원본과 동일한 Pretendard CDN 서체 로딩을 위해 인터넷 연결이 필요하며, 서체나 이미지 로딩이 실패하면 PDF 생성을 중단합니다.

## Override 형식

로컬에서 `data/variants/<name>.yml`을 만듭니다. 이름은 영문 소문자·숫자·하이픈·밑줄만 허용합니다.

```yaml
version: 1
label: 회사명
resume:
  skills:
    order: [Observability, Backend]
  projects:
    order: [slink]
    patch:
      slink:
        summary: 이 지원에서 강조할 소개 문구
  profile:
    intro:
      patch:
        개발과 운영을 연결합니다.:
          body: 지원 직무에 맞게 수정한 소개 본문
```

객체는 지정한 필드만 병합하고 미지정 필드는 상속합니다. 배열을 YAML 목록으로 직접 대체할 수 없습니다.

| 연산 | 동작 |
| --- | --- |
| `order` | 지정한 항목을 먼저 배치. 나머지는 원본 순서로 모두 유지 |
| `patch` | 식별자를 키로 특정 항목의 필드만 수정 |
| `append` | 성과·기술 등 문자열 목록에 새 문구를 추가. 추가 문구도 `order`에 포함 가능. 객체 추가는 공통 원본에서 관리 |

배열 항목 식별자는 `slug` → `company` → `group` → `title` → `label` 순으로 선택합니다. 문자열 목록(성과·해결 방법·활동 notes 등)은 **원본 문자열 전체**가 식별자입니다. 배열 인덱스는 사용하지 않습니다. 예를 들어 실무 프로젝트는 `experience.patch.<회사명>.projects.patch.<slug>`, 상세는 `details.patch.<기존 제목>`으로 접근합니다. 제목 변경은 기존 제목을 키로 지정한 뒤 `title`을 수정합니다. `slug`, `company`, `group`은 식별자이므로 변경을 금지합니다.

중복 식별자, 존재하지 않는 키, 잘못된 필드, 빈 값·삭제·자료형 변경은 오류입니다. 공통 원본의 제목이나 성과 문자열이 바뀌어 기존 식별자가 사라지면 안전하게 실패하므로 로컬 Override의 해당 키도 갱신해야 합니다. 배열 순서 변경에는 영향을 받지 않습니다. 공통 원본에 새로운 항목이 추가되면 다음 빌드에 자동 상속됩니다.

## 공개 배포와 로컬 파일 보호

- `/data/variants/`와 `/output/`은 `.gitignore` 대상이며 이 저장소에 올리지 않습니다. 로컬 파일의 백업은 비공개 위치에서 별도로 관리하세요.
- Pages는 인자 없는 `npm run build`로 생성한 `dist/`만 배포합니다.
- Actions는 기업별 경로가 이미 Git에 추적되면 배포를 실패시킵니다. `.gitignore`만으로 과거 추적 파일이 숨겨지지는 않습니다.
- 확인: `git ls-files data/variants output` 결과가 비어 있어야 합니다. `git check-ignore data/variants/<name>.yml output/<name>/index.html`로 제외 상태를 확인합니다.
- 로컬에서 빌드한 기업별 출력은 `dist/`에 복사하지 마세요. `git add -f`로 무시 규칙을 우회하지 마세요.
