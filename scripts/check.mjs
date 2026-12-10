import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url);
const html = await readFile(new URL('index.html', root), 'utf8');
const papers = JSON.parse(await readFile(new URL('content/publications.json', root), 'utf8'));
assert.equal(papers.length, 20, 'Preserve the full publication archive.');
const topics = ['MLLM', 'Video Understanding (eg. Video LLM, Video Agent)', 'Embodied AI', 'Efficient AI'];
const filterLabels = [...html.matchAll(/class="filter"[^>]*>([^<]+)<\/button>/g)].map(match => match[1]);
assert.deepEqual(filterLabels, ['All', ...topics], 'All and the four research filters must appear in the requested order.');
assert.equal(new Set(papers.map(paper => paper.title.toLowerCase())).size, papers.length, 'Duplicate publications.');
assert.equal(papers.filter(paper => paper.status === 'preprint').length, 6);
const articles = [...html.matchAll(/<article class="paper"[\s\S]*?<\/article>/g)].map(match => match[0]);
assert.equal(articles.length, 15, 'Show lead contributions and the two additional MLLM collaborations.');
assert(html.includes('Showing 15 of 15 publications'), 'Initial publication count is stale.');
assert.equal(papers.filter(paper => articles.some(article => article.includes(paper.title))).length, 15, 'Missing or duplicated selected publications.');
for (const image of ['AAAI2027-MACN.png', 'TCSVT2025.png', 'IJCAI2025_YR.png', 'IJCAI25_GWX.png', 'TMM2024_ghl.png']) {
  assert(!articles.some(article => article.includes(`src="Figures/${image}"`)), 'Unselected coauthored paper is displayed.');
}
for (const image of ['RSIPO.png', 'MedJev.png']) {
  const article = articles.find(article => article.includes(`src="Figures/${image}"`));
  assert(article && article.includes('data-topics="[&quot;MLLM&quot;]"'), 'Additional coauthored papers must appear under MLLM only.');
}
const displayedTopics = articles.map(article => JSON.parse(article.match(/data-topics="([^"]*)"/)[1].replaceAll('&quot;', '"')));
assert.deepEqual(topics.map(topic => displayedTopics.filter(values => values.includes(topic)).length), [6, 7, 3, 2], 'Research filter counts are incorrect.');
assert.equal((html.match(/class="contribution-marker" title="Equal contribution"/g) || []).length, 10, 'Mark both first authors of each co-first-author work.');
assert.equal((html.match(/class="contribution-marker" title="Project leader"/g) || []).length, 1);
assert(html.includes('<span class="contribution-symbol">†</span> Equal contribution'));
assert(html.includes('<span class="contribution-symbol">‡</span> Project leader'));
assert.equal((html.match(/class="paper-highlight"/g) || []).length, 1);
assert(articles.find(article => article.includes('src="Figures/TPAMI2026.png"')).includes('ESI Highly Cited Paper'), 'Highlight the specified TPAMI paper.');
assert(html.includes('Accepted: 4 first-author') && html.includes('/ 5 co-first-author'), 'Accepted authorship totals changed.');
assert(!html.includes('{{'), 'Unrendered template placeholder.');
assert(!/Binqian Xu<\/strong>|xubinq11|xbq_pic|user=8_28/.test(html), 'Template identity remains.');
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
assert.equal(ids.length, new Set(ids).size, 'Duplicate HTML IDs.');
for (const match of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
  const value = match[1];
  if (value.startsWith('#')) { assert(ids.includes(value.slice(1)), `Missing anchor ${value}`); continue; }
  if (/^(https:|mailto:)/.test(value)) continue;
  await access(new URL(value, root));
}
for (const paper of papers) {
  assert(paper.authors.includes('Hongyu Qu'));
  assert(Array.isArray(paper.topics) && paper.topics.every(topic => topics.includes(topic)), 'Unknown research category.');
  if (paper.url) assert.equal(new URL(paper.url).protocol, 'https:');
  await access(new URL('Figures/' + paper.image, root));
}
assert.equal(await readFile(new URL('dist/index.html', root), 'utf8'), html, 'Deployment output differs.');
console.log(`Passed: 15 selected publications from ${papers.length} records, research filters, contribution markers, ESI highlight, local assets, section links, and deployment output.`);
