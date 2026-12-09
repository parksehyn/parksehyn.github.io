import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';
import { loadResume, variantArgument } from './variants.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const variant = variantArgument(process.argv.slice(2));
if (!variant) throw new Error('PDF는 --variant <이름>을 지정해야 합니다.');
const { data, out, label } = loadResume(root, variant);
if (/[\x00-\x1f/\\]/.test(data.profile.name)) throw new Error('잘못된 PDF 파일명입니다.');
execFileSync(process.execPath, [join(root, 'src/build.mjs'), '--variant', variant], { stdio: 'inherit' });
const publicBase = 'https://parksehyn.github.io/';
let browser;
try {
  if (process.env.PDF_BROWSER_PATH) browser = await chromium.launch({ executablePath: process.env.PDF_BROWSER_PATH });
  else {
    try { browser = await chromium.launch(); }
    catch { browser = await chromium.launch({ channel: 'chrome' }); }
  }
} catch {
  throw new Error('PDF 브라우저가 없습니다. npx playwright install chromium 또는 Chrome 설치 후 다시 실행하세요. PDF_BROWSER_PATH로 실행 파일을 지정할 수도 있습니다.');
}
try {
  const page = await browser.newPage();
  const has = v => Array.isArray(v) ? v.some(has) : v !== undefined && v !== null && String(v).trim() !== '';
  const hasDetail = p => has(p.images) || (p.details ?? []).some(d => has(d.problem) || has(d.result));
  const detailPaths = [
    ...(data.experience ?? []).flatMap(e => (e.projects ?? []).filter(p => p.slug && hasDetail(p)).map(p => `work/${p.slug}/index.html`)),
    ...(data.projects ?? []).filter(hasDetail).map(p => `projects/${p.slug}/index.html`),
  ];
  let head;
  const parts = [];
  for (const relative of ['index.html', ...detailPaths]) {
    await page.goto(pathToFileURL(join(out, relative)).href, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const fragment = await page.evaluate(({ relative, publicBase }) => {
      for (const img of document.images) { img.src = img.src; img.loading = 'eager'; }
      for (const a of document.querySelectorAll('a[href]')) {
        const href = a.getAttribute('href');
        if (!/^(https?:|mailto:|tel:)/i.test(href)) {
          const url = new URL(href, new URL(relative, publicBase));
          url.pathname = url.pathname.replace(/index\.html$/, '');
          a.href = url.href;
        }
      }
      return { head: document.head.innerHTML, body: document.querySelector('main').innerHTML };
    }, { relative, publicBase });
    head ??= fragment.head;
    parts.push(`<main class="wrap pdf-part">${fragment.body}</main>`);
  }
  await page.setContent(`<!doctype html><html lang="ko"><head>${head}<style>
    @page { size: A4; margin: 14mm; }
    @media print {
      .pdf-part + .pdf-part { break-before: page; }
      .links { display: flex; }
      .project, .xproj, .detail, .intro-item, .row { break-inside: avoid; }
      .bullets li, .awards li { break-inside: avoid; }
      h1, h2, h3, h4 { break-after: avoid; }
      figure img { max-height: 220mm; object-fit: contain; }
      .pdf-part .hero { flex-direction: row; }
    }
  </style></head><body>${parts.join('\n')}</body></html>`, { waitUntil: 'networkidle' });
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(img => img.decode()));
    if (!document.fonts.check('16px Pretendard')) throw new Error('Pretendard 서체를 불러오지 못했습니다. 인터넷 연결을 확인하세요.');
    if ([...document.querySelectorAll('a[href]')].some(a => a.href.startsWith('file:'))) throw new Error('PDF에 로컬 링크가 남았습니다.');
  });
  const path = join(out, `${data.profile.name}_${label}_이력서.pdf`);
  await page.pdf({ path, format: 'A4', preferCSSPageSize: true, printBackground: true, tagged: true });
  console.log(`PDF: ${path} (index + ${detailPaths.length} detail pages; public links)`);
} finally { await browser.close(); }
