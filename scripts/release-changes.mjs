// Names a release after the pull requests it publishes, and lists them.
// Usage: node scripts/release-changes.mjs base
//        node scripts/release-changes.mjs title|summary <base-ref>
// "base" prints the commit of the last successful release and needs GH_TOKEN and GITHUB_REPOSITORY.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Must match the fallback of run-name in .github/workflows/release.yml.
export const PREPARE_RUN_NAME = 'הכנת פרסום';
const MAX_TITLE_LENGTH = 200;

const run = (command, args) => execFileSync(command, args, { encoding: 'utf8' });

/** Newest-first runs of release.yml; preparation runs succeed too, but publish nothing. */
export function lastReleasedSha(runs) {
  return runs.find(item => item.display_title !== PREPARE_RUN_NAME)?.head_sha || '';
}

/** One entry per first-parent commit: a merged pull request, or a direct commit. */
export function describeCommit(subject, body = '') {
  const merge = subject.match(/^Merge pull request #(\d+) from /);
  if (merge) return { number: Number(merge[1]), title: body.trim().split('\n')[0].trim() || subject };
  const squash = subject.match(/^(.*\S)\s+\(#(\d+)\)$/);
  if (squash) return { number: Number(squash[2]), title: squash[1] };
  return { number: null, title: subject };
}

export function releaseTitle(changes, latest) {
  if (!changes.length) return shorten(`פרסום חוזר: ${latest.title}`);
  for (let shown = changes.length; shown > 0; shown -= 1) {
    const rest = changes.length - shown;
    const title = changes.slice(0, shown).map(change => change.title).join(' · ') + (rest ? ` · ועוד ${rest}` : '');
    if (title.length <= MAX_TITLE_LENGTH || shown === 1) return shorten(title);
  }
}

function shorten(title) {
  const characters = [...title];
  return characters.length <= MAX_TITLE_LENGTH ? title : `${characters.slice(0, MAX_TITLE_LENGTH - 1).join('')}…`;
}

export function releaseSummary(changes) {
  if (!changes.length) return '## מה עולה לאוויר\n\nאין שינויים חדשים מאז הפרסום הקודם.\n';
  // A bare #number becomes a link to the pull request in GitHub's job summary.
  const lines = changes.map(({ number, title }) => `- ${title.replace(/[\\`*_[\]<>]/g, '\\$&')}${number ? ` (#${number})` : ''}`);
  return `## מה עולה לאוויר\n\n${lines.join('\n')}\n`;
}

function readCommits(...args) {
  return run('git', ['log', '--first-parent', '--format=%s%x1f%b%x1e', ...args])
    .split('\x1e').map(entry => entry.trim()).filter(Boolean)
    .map(entry => describeCommit(...entry.split('\x1f')));
}

function main([command, baseRef]) {
  if (command === 'base') {
    const path = `repos/${process.env.GITHUB_REPOSITORY}/actions/workflows/release.yml/runs?branch=main&status=success&per_page=50`;
    return `${lastReleasedSha(JSON.parse(run('gh', ['api', path])).workflow_runs) || 'HEAD^'}\n`;
  }
  if (!baseRef || !['title', 'summary'].includes(command)) throw new Error('usage: release-changes.mjs base | title <base-ref> | summary <base-ref>');
  const changes = readCommits(`${baseRef}..HEAD`);
  return command === 'title' ? `${releaseTitle(changes, readCommits('-1')[0])}\n` : releaseSummary(changes);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) process.stdout.write(main(process.argv.slice(2)));
