import { execFileSync } from 'node:child_process';
const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0');
if (tracked.some(p => /^(data\/variants|output)\//.test(p))) {
  throw new Error('기업별 데이터 또는 출력물이 Git에 추적되고 있습니다. 공개 배포를 중단합니다.');
}
console.log('Public build: no tracked local variants or output.');
