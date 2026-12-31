import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PREPARE_RUN_NAME, describeCommit, lastReleasedSha, releaseSummary, releaseTitle } from '../scripts/release-changes.mjs';

const workflow = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');

test('merged pull requests are named by their title', () => {
  assert.deepEqual(describeCommit('Merge pull request #30 from o/branch', 'כותרת\n\nעוד'), { number: 30, title: 'כותרת' });
  assert.deepEqual(describeCommit('כותרת (#31)', 'גוף'), { number: 31, title: 'כותרת' });
  assert.deepEqual(describeCommit('fix: direct commit'), { number: null, title: 'fix: direct commit' });
});

test('release title covers one, several, many and no pull requests', () => {
  const change = title => ({ number: 1, title });
  assert.equal(releaseTitle([change('א')]), 'א');
  assert.equal(releaseTitle([change('ב'), change('א')]), 'ב · א');
  const many = releaseTitle(Array.from({ length: 12 }, () => change('כותרת ארוכה של שינוי באתר')));
  assert.ok(many.length <= 200);
  assert.match(many, / · ועוד \d+$/);
  assert.equal([...releaseTitle([change('א'.repeat(400))])].length, 200);
  assert.equal(releaseTitle([], change('א')), 'פרסום חוזר: א');
});

test('release summary lists every pull request with its number', () => {
  assert.match(releaseSummary([{ number: 7, title: 'א_ב' }, { number: null, title: 'ג' }]), /- א\\_ב \(#7\)\n- ג\n/);
  assert.match(releaseSummary([]), /אין שינויים חדשים/);
});

test('preparation runs never count as the last release', () => {
  assert.equal(lastReleasedSha([
    { display_title: PREPARE_RUN_NAME, head_sha: 'new' },
    { display_title: 'Release', head_sha: 'released' }
  ]), 'released');
  assert.equal(lastReleasedSha([]), '');
  assert.ok(workflow.includes(`run-name: \${{ inputs.title || '${PREPARE_RUN_NAME}' }}`));
});

test('a preparation run cannot reach the deploy jobs', () => {
  const job = name => workflow.match(new RegExp(`\\n  ${name}:\\n([\\s\\S]*?)(?=\\n  [a-z-]+:\\n|$)`))?.[1] || '';
  assert.match(job('prepare'), /if: inputs\.title == ''/);
  assert.match(job('validate'), /if: inputs\.title != ''/);
  assert.doesNotMatch(job('deploy-worker'), /\n    if:/);
  assert.match(job('deploy-pages'), /if: \$\{\{ !cancelled\(\) && needs\.build-pages\.result == 'success' \}\}/);
  assert.match(job('build-pages'), /needs\.prepare-article-qa\.result == 'success'/);
});
