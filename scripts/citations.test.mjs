import assert from 'node:assert/strict';
import test from 'node:test';
import { parseScholar, parseSerpApi, refreshCitations } from './update-citations.mjs';

const url = 'https://scholar.google.com/citations?user=example&hl=en';
const publications = Array.from({ length: 5 }, (_, i) => ({ title: `Paper ${i}` }));
const fixture = `<div id="gsc_prf_in">Example</div><table id="gsc_rsb_st"><tr><td class="gsc_rsb_std">123</td></tr></table>${publications.map((paper, i) => `<tr class="gsc_a_tr"><td><a class="gsc_a_at" href="/citations?user=example&amp;citation_for_view=example:${i}">${paper.title}</a></td><td><a class="gs_ibl gsc_a_ac" href="${i ? `/scholar?cites=${i}` : ''}">${i || ''}</a></td></tr>`).join('')}`;
const parsed = parseScholar(fixture, url);

test('reads Scholar counts, including genuine zeroes and citation links', () => {
  assert.equal(parsed.citations, 123);
  assert.equal(parsed.rows[0].citations, 0);
  assert.equal(new URL(parsed.rows[0].url).searchParams.get('citation_for_view'), 'example:0');
  assert.equal(parsed.rows[4].url, 'https://scholar.google.com/scholar?cites=4');
});
test('rejects blocked, partial, malformed, or wrong-profile responses', () => {
  for (const html of ['<h1>Captcha</h1>', fixture.replaceAll('gsc_a_tr', 'changed-layout'), fixture.replace('example:0', 'other:0'), fixture.replace('>1</a>', '>N/A</a>')]) {
    assert.throws(() => parseScholar(html, url));
  }
});
test('matches normalized titles and retains unmatched cached counts with their old date', () => {
  const old = { citations: 100, url, papers: [{ title: 'Missing paper', citationId: 'example:missing', citations: 7, checkedAt: '2026-12-01', url }] };
  const result = refreshCitations(old, [...publications.map(p => ({ title: `${p.title.toUpperCase()}.` })), { title: 'Missing paper' }, { title: 'Not indexed yet' }], parsed, '2026-12-11');
  assert.equal(result.matched, 5);
  assert.equal(result.data.papers.length, 6);
  assert.equal(result.data.papers[5].citations, 7);
  assert.equal(result.data.papers[5].checkedAt, '2026-12-01');
  assert.equal(result.warnings.length, 2);
});
test('uses cached Scholar IDs when the indexed title changes and supports explicit aliases', () => {
  const old = { citations: 100, url, papers: [{ title: 'Paper 0', citationId: 'example:0', citations: 0 }] };
  const renamed = { ...parsed, rows: parsed.rows.map((row, i) => i ? row : { ...row, title: 'Revised title' }) };
  assert.equal(refreshCitations(old, publications, renamed, '2026-12-11').matched, 5);
  const aliases = publications.map((paper, i) => i ? paper : { title: 'Different title', scholarAliases: ['Revised title'] });
  assert.equal(refreshCitations({ citations: 100, url }, aliases, renamed, '2026-12-11').matched, 5);
});
test('refuses suspicious total changes and insufficient matches', () => {
  assert.throws(() => refreshCitations({ citations: 300, url }, publications, parsed, '2026-12-11'));
  assert.throws(() => refreshCitations({ citations: 100, url }, publications.map(p => ({ title: 'Unmatched ' + p.title })), parsed, '2026-12-11'));
});

const apiFixture = {
  search_metadata: { status: 'Success' }, search_parameters: { author_id: 'example' },
  cited_by: { table: [{ citations: { all: 123 } }] },
  articles: parsed.rows.map(row => ({ title: row.title, citation_id: row.citationId, link: row.url, cited_by: { value: row.citations, link: row.url } }))
};
test('Scholar API preserves the same source, zeroes, and citing-paper links', () => {
  assert.deepEqual(parseSerpApi(apiFixture, url), parsed);
  const unknown = structuredClone(apiFixture);
  unknown.articles.push({ title: 'Unknown count', citation_id: 'example:unknown' });
  assert.equal(parseSerpApi(unknown, url).rows.length, 5);
});
test('Scholar API accepts numeric strings and preserves unknown counts as unknown', () => {
  const payload = structuredClone(apiFixture);
  payload.articles.forEach(article => { article.cited_by.value = String(article.cited_by.value); });
  payload.articles.push({ title: 'Null count', citation_id: 'example:null', cited_by: { value: null } });
  payload.articles.push({ title: 'Empty count', citation_id: 'example:empty', cited_by: { value: '' } });
  assert.deepEqual(parseSerpApi(payload, url), parsed);
  payload.articles[4].cited_by.value = '1,234';
  assert.equal(parseSerpApi(payload, url).rows[4].citations, 1234);
});
test('Scholar API rejects errors, wrong authors, invalid counts, and unrelated URLs', () => {
  for (const mutate of [p => { p.error = 'Quota exhausted'; }, p => { p.search_parameters.author_id = 'other'; }, p => { p.articles[0].cited_by.value = 'N/A'; }, p => { p.articles[0].cited_by.value = -1; }, p => { p.articles[0].cited_by.link = 'https://example.com/'; }]) {
    const payload = structuredClone(apiFixture); mutate(payload);
    assert.throws(() => parseSerpApi(payload, url));
  }
});
