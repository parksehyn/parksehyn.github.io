// data/resume.yml → dist/ (정적 HTML)
// 사용: node src/build.mjs
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as simpleIcons from 'simple-icons';
import { loadResume, variantArgument } from './variants.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { out, data } = loadResume(root, variantArgument(process.argv.slice(2)));
const css = readFileSync(join(root, 'src/style.css'), 'utf8');

/* ---------- helpers ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const has = (v) => (Array.isArray(v) ? v.filter(has).length > 0 : v !== undefined && v !== null && String(v).trim() !== '');
const list = (v) => (Array.isArray(v) ? v.filter(has) : []);
// **굵게** 와 `코드`만 지원하는 아주 작은 인라인 마크업
const md = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`(.+?)`/g, '<code>$1</code>');
const join_ = (arr, sep = ' · ') => list(arr).map(esc).join(sep);
const chips = (items) => (has(items) ? `<ul class="chips">${list(items).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '');
const bullets = (items) => (has(items) ? `<ul class="bullets">${list(items).map((t) => `<li>${md(t)}</li>`).join('')}</ul>` : '');
const section = (id, title, body) => (body.trim() ? `<section id="${id}"><h2>${esc(title)}</h2>${body}</section>` : '');
const row = (meta, body) => `<div class="row"><div class="row-meta">${meta}</div><div class="row-body">${body}</div></div>`;
const extLinks = (links) =>
  has(links)
    ? `<p class="links">${list(links).filter((l) => has(l.href)).map((l) => `<a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join('')}</p>`
    : '';

const projects = list(data.projects);
// 상세 페이지는 카드에 없는 내용(이미지, 문제·결과)이 있을 때만 만든다. 카드와 같은 내용만 반복하는 페이지는 만들지 않음.
const hasDetail = (p) => has(p.images) || list(p.details).some((d) => has(d.problem) || has(d.result));

/* ---------- layout ---------- */
const page = ({ title, description, body, depth = 0 }) => {
  const up = '../'.repeat(depth);
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<link rel="icon" href="${up}assets/favicon.png">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
<style>${css}</style>
</head>
<body>
<main class="wrap">
${body}
</main>
<footer class="wrap foot">
  <span>© ${new Date().getFullYear()} ${esc(data.profile.name)}</span>
  <span>Last updated ${new Date().toISOString().slice(0, 10)}</span>
</footer>
</body>
</html>
`;
};

/* ---------- index ---------- */
function header() {
  const p = data.profile;
  const contacts = list(p.contacts).filter((c) => has(c.value));
  const introItem = (t) => (typeof t === 'string' ? `<p>${md(t)}</p>` : `<div class="intro-item"><h3>${md(t.title)}</h3>${has(t.body) ? `<p>${md(t.body)}</p>` : ''}</div>`);
  return `<header class="hero">
  <div class="hero-text">
    <h1>안녕하세요, ${esc(p.name)}입니다.</h1>
    ${has(p.role) ? `<p class="role">${esc(p.role)}</p>` : ''}
    ${contacts.length ? `<dl class="contacts">${contacts.map((c) => `<dt>${esc(c.label)}</dt><dd>${has(c.href) ? `<a href="${esc(c.href)}">${esc(c.value)}</a>` : esc(c.value)}</dd>`).join('')}</dl>` : ''}
  </div>
  ${has(p.photo) ? `<img class="photo" src="${esc(p.photo)}" alt="${esc(p.name)} 사진" width="150" height="200">` : ''}
</header>
<hr class="hero-rule">
${has(p.intro) ? `<div class="intro">${list(p.intro).map(introItem).join('')}</div>` : ''}`;
}

const education = (items = data.education) =>
  list(items)
    .map((e) => row(esc(e.period), `<h3>${esc(e.title)}</h3>${has(e.sub) ? `<p class="sub">${esc(e.sub)}</p>` : ''}${bullets(e.notes)}`))
    .join('');

// 수상 · 자격 공용: 제목, 보조 설명(기관 등), 날짜
const plainList = (items) =>
  list(items).length
    ? `<ul class="awards">${list(items)
        .map((a) => `<li><span class="what">${esc(a.title)}${has(a.sub) ? ` <span class="sub-inline">${esc(a.sub)}</span>` : ''}</span><span class="when">${esc(a.date)}</span></li>`)
        .join('')}</ul>`
    : '';

const activities = () =>
  list(data.activities)
    .map((a) => row(esc(a.period), `<h3>${esc(a.title)}</h3>${has(a.sub) ? `<p class="sub">${esc(a.sub)}</p>` : ''}${bullets(a.notes)}`))
    .join('');

/* ---------- tech icons ---------- */
// 기술 이름 → Simple Icons slug (+ 선택: 색 덮어쓰기). 로고가 없는 개념형 항목은 간단한 선 아이콘을 쓴다.
const TECH_ICONS = {
  'Python': { slug: 'python' },
  'FastAPI': { slug: 'fastapi' },
  'Java': { slug: 'openjdk', color: 'E76F00' },
  'Spring Boot': { slug: 'springboot' },
  'Spring Batch': { slug: 'spring' },
  'PostgreSQL': { slug: 'postgresql' },
  'pgvector': { slug: 'postgresql' },
  'Docker': { slug: 'docker' },
  'GitHub Actions': { slug: 'githubactions' },
  'Jenkins': { slug: 'jenkins' },
  'GitLab CI': { slug: 'gitlab' },
  'Nexus': { slug: 'sonatype' },
  'Harbor': { slug: 'harbor' },
  'Trivy': { slug: 'trivy' },
  'Prometheus': { slug: 'prometheus' },
  'OpenTelemetry': { slug: 'opentelemetry', color: 'F5A800' },
  'Grafana': { slug: 'grafana' },
  'Kubernetes': { slug: 'kubernetes' },
  'SQLAlchemy': { slug: 'sqlalchemy' },
  'OpenAI API': { slug: 'openai' },
  'Gemini (Vertex AI)': { slug: 'googlegemini' },
  'Voyage AI': { glyph: 'vector' },
  'Ollama': { slug: 'ollama' },
  'MySQL': { slug: 'mysql' },
  'MongoDB': { slug: 'mongodb' },
  'AWS (EC2 · RDS)': { slug: 'amazonwebservices', color: 'FF9900' },
  'OpenSearch': { slug: 'opensearch' },
  'Upstage API': { glyph: 'doc' },
  'EXAONE': { glyph: 'agent' },
  'BM25 하이브리드 검색': { glyph: 'search' },
  'SQL': { glyph: 'database' },
  'ReAct Agent': { glyph: 'agent' },
  'SSE': { glyph: 'stream' },
};
// 브랜드 로고가 없는 항목용 선 아이콘 (24x24, stroke)
const GLYPHS = {
  vector: '<circle cx="6" cy="17" r="2"/><circle cx="18" cy="7" r="2"/><circle cx="17" cy="18" r="2"/><path d="M8 16l8-8"/><path d="M8 17h7"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 12h6"/><path d="M9 16h6"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  agent: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 8V4"/><circle cx="12" cy="3" r="1"/><circle cx="9" cy="14" r="1.2"/><circle cx="15" cy="14" r="1.2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/>',
  stream: '<path d="M5 12a7 7 0 0 1 7-7"/><path d="M5 12a7 7 0 0 0 7 7"/><path d="M9 12a3 3 0 0 1 3-3"/><path d="M9 12a3 3 0 0 0 3 3"/><path d="M14 12h7"/><path d="M18 9l3 3-3 3"/>',
};
const siBySlug = new Map(Object.values(simpleIcons).filter((i) => i && i.slug).map((i) => [i.slug, i]));
function techIcon(name) {
  const spec = TECH_ICONS[name];
  if (!spec) return '';
  if (spec.glyph) return `<svg class="ti" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GLYPHS[spec.glyph]}</svg>`;
  const icon = siBySlug.get(spec.slug);
  if (!icon) return '';
  const hex = spec.color || icon.hex;
  const fill = hex === '000000' ? 'currentColor' : `#${hex}`;
  return `<svg class="ti" viewBox="0 0 24 24" fill="${fill}" aria-hidden="true"><path d="${icon.path}"/></svg>`;
}
const techChips = (items) =>
  has(items) ? `<ul class="chips tech">${list(items).map((t) => `<li>${techIcon(t)}${esc(t)}</li>`).join('')}</ul>` : '';

const skills = () =>
  list(data.skills)
    .map((s) => row(`<span class="label">${esc(s.group)}</span>`, `${techChips(s.items)}${has(s.note) ? `<p class="sub">${md(s.note)}</p>` : ''}`))
    .join('');

// 경력: 왼쪽 회사 · 기간 · 직위, 오른쪽 참여 프로젝트별 블록
const xtags = (tags) => (has(tags) ? `<p class="xtags">${list(tags).map((t) => `<span>${esc(t)}</span>`).join('')}</p>` : '');
const expHasDetail = (p) => has(p.slug) && hasDetail(p);
const expProject = (p) => {
  const href = expHasDetail(p) ? `work/${esc(p.slug)}/` : '';
  return `<div class="xproj">
  ${xtags(p.tags)}
  <h3>${href ? `<a class="plain" href="${href}">${esc(p.title)}</a>` : esc(p.title)}</h3>
  ${has(p.period) ? `<p class="meta">${esc(p.period)}</p>` : ''}
  ${has(p.role) ? `<p class="sub">${md(p.role)}</p>` : ''}
  ${chips(p.tech)}
  ${bullets(p.highlights || p.items)}
  ${href ? `<p class="links"><a href="${href}">자세히 보기 →</a></p>` : ''}
</div>`;
};
const expProjects = () => list(data.experience).flatMap((x) => list(x.projects).map((p) => ({ ...p, company: x.company })));

// 경력: 회사 · 기간 · 직위와 참여 프로젝트 이름만 짧게. 프로젝트 내용은 프로젝트 구역에 카드로 나온다.
const experience = () =>
  list(data.experience)
    .map((x) =>
      row(
        `<span>${esc(x.period)}</span>`,
        `<h3 class="company">${esc(x.company)}</h3>${has(x.role) ? `<p class="sub">${esc(x.role)}</p>` : ''}${has(x.summary) ? `<p class="xsum">${md(x.summary)}</p>` : ''}${
          has(x.projects)
            ? `<ul class="xlist">${list(x.projects).map((p) => `<li><a href="#work-${esc(p.slug)}">${esc(p.title)}</a><span>${esc(p.period || '')}</span></li>`).join('')}</ul>`
            : ''
        }`
      )
    )
    .join('');

// 실무 프로젝트 카드: 프로젝트 구역 맨 위에 회사 표시와 함께 나온다.
function workCard(p) {
  const href = expHasDetail(p) ? `work/${esc(p.slug)}/` : '';
  const meta = [p.company, p.period, p.role].filter(has);
  return `<article class="project" id="work-${esc(p.slug)}">
  <h3 class="ptitle">${href ? `<a href="${href}">${esc(p.title)}</a>` : esc(p.title)}</h3>
  ${meta.length ? `<p class="meta">${join_(meta, ' | ')}</p>` : ''}
  ${has(p.summary) ? `<p class="summary">${md(p.summary)}</p>` : ''}
  ${chips(p.tech)}
  ${bullets(p.highlights || p.items)}
  ${href ? `<p class="links"><a href="${href}">자세히 보기 →</a></p>` : ''}
</article>`;
}

function projectCard(p) {
  const icon = has(p.icon) ? `<img class="picon" src="${esc(p.icon)}" alt="" width="28" height="28">` : '';
  const meta = [p.period, ...list(p.meta)].filter(has);
  return `<article class="project">
  <h3 class="ptitle">${icon}${hasDetail(p) ? `<a href="projects/${esc(p.slug)}/">${esc(p.title)}</a>` : esc(p.title)}</h3>
  ${meta.length ? `<p class="meta">${join_(meta, ' | ')}</p>` : ''}
  ${has(p.summary) ? `<p class="summary">${md(p.summary)}</p>` : ''}
  ${chips(p.tech)}
  ${bullets(p.highlights)}
  <p class="links">${hasDetail(p) ? `<a href="projects/${esc(p.slug)}/">자세히 보기 →</a>` : ''}${list(p.links).filter((l) => has(l.href)).map((l) => `<a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join('')}</p>
</article>`;
}

const index = page({
  title: `${data.profile.name} | ${data.profile.role}`,
  description: ((t) => (typeof t === 'string' ? t : [t?.title, t?.body].filter(has).join(' ')))(list(data.profile.intro)[0]) || '',
  body: [
    header(),
    section('experience', '경력', experience()),
    section('education', '학력', education()),
    section('military', '병역', education(data.military)),
    section('awards', '수상', plainList(data.awards)),
    section('certs', '자격 · 어학', plainList(data.certs)),
    section('activities', '활동', activities()),
    section('skills', '기술', skills()),
    section('projects', '프로젝트', expProjects().map(workCard).join('') + projects.map(projectCard).join('')),
  ].join('\n'),
});

/* ---------- project detail ---------- */
function detailPage(p, back = '#projects') {
  const meta = [p.company, p.period, ...list(p.meta)].filter(has);
  const blocks = list(p.details)
    .map((d) => {
      const parts = [
        has(d.problem) ? `<div class="pr"><span class="k">문제</span><div>${md(d.problem)}</div></div>` : '',
        has(d.solution) ? `<div class="pr"><span class="k">해결</span><div>${Array.isArray(d.solution) ? bullets(d.solution) : `<p>${md(d.solution)}</p>`}</div></div>` : '',
        has(d.result) ? `<div class="pr"><span class="k">결과</span><div>${md(d.result)}</div></div>` : '',
      ].join('');
      return parts ? `<div class="detail"><h3>${esc(d.title)}</h3>${parts}</div>` : '';
    })
    .join('');
  const figs = list(p.images)
    .map((im) => `<figure><img src="../../${esc(im.src)}" alt="${esc(im.caption || p.title)}" loading="lazy">${has(im.caption) ? `<figcaption>${esc(im.caption)}</figcaption>` : ''}</figure>`)
    .join('');
  return page({
    title: `${p.title} | ${data.profile.name}`,
    description: p.summary || '',
    depth: 2,
    body: `<p class="back"><a href="../../${back}">← ${esc(data.profile.name)}</a></p>
<header class="phead">
  ${xtags(p.tags)}
  <h1 class="ptitle big">${has(p.icon) ? `<img class="picon" src="../../${esc(p.icon)}" alt="" width="40" height="40">` : ''}${esc(p.title)}</h1>
  ${meta.length ? `<p class="meta">${join_(meta, ' | ')}</p>` : ''}
  ${has(p.summary) ? `<p class="summary">${md(p.summary)}</p>` : ''}
  ${chips(p.tech)}
  ${extLinks(p.links)}
</header>
${figs ? `<div class="figs">${figs}</div>` : ''}
${blocks ? `<section><h2>무엇을 했나</h2>${blocks}</section>` : ''}`,
  });
}

/* ---------- write ---------- */
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'index.html'), index);
for (const p of projects.filter(hasDetail)) {
  mkdirSync(join(out, 'projects', p.slug), { recursive: true });
  writeFileSync(join(out, 'projects', p.slug, 'index.html'), detailPage(p));
}
for (const p of expProjects().filter(expHasDetail)) {
  mkdirSync(join(out, 'work', p.slug), { recursive: true });
  writeFileSync(join(out, 'work', p.slug, 'index.html'), detailPage(p, '#experience'));
}
if (existsSync(join(root, 'assets'))) cpSync(join(root, 'assets'), join(out, 'assets'), { recursive: true });
writeFileSync(join(out, '.nojekyll'), '');
console.log(`built: index + ${projects.filter(hasDetail).length} project pages`);
