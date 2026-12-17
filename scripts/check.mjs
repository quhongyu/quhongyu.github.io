import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { normalizeTitle } from './update-citations.mjs';
const root = new URL('../', import.meta.url);
const html = await readFile(new URL('index.html', root), 'utf8');
const papers = JSON.parse(await readFile(new URL('content/publications.json', root), 'utf8'));
const scholar = JSON.parse(await readFile(new URL('content/scholar.json', root), 'utf8'));
assert(Number.isInteger(scholar.citations) && scholar.citations >= 0, 'Invalid Scholar citation total.');
assert.equal(new Set(scholar.papers.map(paper => normalizeTitle(paper.title))).size, scholar.papers.length, 'Duplicate citation records.');
for (const entry of scholar.papers) {
  assert(Number.isInteger(entry.citations) && entry.citations >= 0, 'Unknown citation counts must not become zero.');
  assert.equal(new URL(entry.url).origin, 'https://scholar.google.com');
  assert(entry.citationId.startsWith('X6-IzF4AAAAJ:'));
  assert(/^\d{4}-\d{2}-\d{2}$/.test(entry.checkedAt));
}
assert.equal(papers.length, 22, 'Preserve the full publication archive.');
const topics = ['MLLM', 'Video Understanding (eg. Video LLM, Video Agent)', 'Embodied AI', 'Efficient AI'];
const filterLabels = [...html.matchAll(/class="filter"[^>]*>([^<]+)<\/button>/g)].map(match => match[1].replaceAll('&amp;', '&'));
const researchLabels = [...html.matchAll(/<dt>(.*?)<\/dt>/g)].map(match => match[1].replaceAll('&amp;', '&'));
assert.deepEqual(filterLabels, ['All', ...researchLabels], 'Publication filters must match Research Interests, with All first.');
assert.equal(new Set(papers.map(paper => paper.title.toLowerCase())).size, papers.length, 'Duplicate publications.');
assert.equal(papers.filter(paper => paper.status === 'preprint').length, 6);
const articles = [...html.matchAll(/<article class="paper"[\s\S]*?<\/article>/g)].map(match => match[0]);
assert.equal(articles.length, 18, 'Show lead contributions, selected collaborations and additional MLLM papers.');
for (const article of articles) {
  const paper = papers.find(paper => article.includes(`src="Figures/${paper.image}"`));
  const citation = scholar.papers.find(entry => normalizeTitle(entry.title) === normalizeTitle(paper.title));
  assert.equal((article.match(/class="paper-citations(?: citation-pending)?"/g) || []).length, 1, 'Each publication needs a citation link.');
  if (citation) assert(article.includes(`>Cited by <b>${citation.citations}</b></a>`), `Unexpected brackets or stale citation count for ${paper.title}.`);
  else assert(article.includes('citation-pending'), 'Unmatched citations must not show an invented count.');
}
assert(html.includes(`Showing ${articles.length} of ${articles.length} publications`), 'Initial publication count is stale.');
assert.equal(papers.filter(paper => articles.some(article => article.includes(paper.title))).length, articles.length, 'Missing or duplicated selected publications.');
for (const image of ['AAAI2027-MACN.png', 'IJCAI2025_YR.png', 'IJCAI25_GWX.png', 'TMM2024_ghl.png']) {
  assert(!articles.some(article => article.includes(`src="Figures/${image}"`)), 'Unselected coauthored paper is displayed.');
}
for (const image of ['RSIPO.png', 'MedJev.png']) {
  const article = articles.find(article => article.includes(`src="Figures/${image}"`));
  assert(article && article.includes('data-topics="[&quot;MLLM &amp; Agentic Systems&quot;]"'), 'RSIPO and MedJev must appear under MLLM & Agentic Systems only.');
}
const displayedTopics = articles.map(article => JSON.parse(article.match(/data-topics="([^"]*)"/)[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&')));
const iclr2027 = articles.filter(article => article.includes('class="badge">ICLR 2027</span>'));
assert.equal(iclr2027.length, 2, 'Show both accepted ICLR 2027 papers.');
assert(articles[0] === iclr2027[0] && articles[0].includes('Beyond Retrieval:') && articles[0].includes('Guo-Sen Xie'), 'List the ICLR 2027 first-author paper first with the conference author list.');
assert(iclr2027[1].includes('What Still Matters:') && iclr2027[1].includes('Langming Liu, <b>Hongyu Qu</b>, Yujin Yuan'), 'Show the ICLR 2027 collaboration with the correct author order.');
assert.deepEqual(displayedTopics[0], ['Multimodal Understanding & Generation', 'MLLM & Agentic Systems']);
assert.deepEqual(displayedTopics[articles.indexOf(iclr2027[1])], ['MLLM & Agentic Systems']);
assert(iclr2027[1].includes('src="Figures/ReValue.png"'), 'Use the original ReValue framework figure.');
assert(html.includes('Two papers are accepted at <strong>ICLR 2027</strong>'), 'Missing ICLR 2027 news.');
const clusPro = articles.findIndex(article => article.includes('https://arxiv.org/pdf/2502.06501'));
assert.deepEqual(displayedTopics[clusPro], [], 'ClusPro must appear in All only.');
const omniGaze = articles.findIndex(article => article.includes('https://arxiv.org/abs/2510.13660'));
assert.deepEqual(displayedTopics[omniGaze], ['Embodied AI'], 'OmniGaze belongs to All and Embodied AI.');
const locality = articles.findIndex(article => article.includes('src="Figures/TCSVT2025.png"'));
assert.deepEqual(displayedTopics[locality], ['Multimodal Understanding & Generation'], 'The TCSVT collaboration belongs to All and Multimodal Understanding & Generation.');
const localityRecord = scholar.papers.find(entry => entry.citationId === 'X6-IzF4AAAAJ:BqipwSGYUEgC');
assert(localityRecord && articles[locality].includes(localityRecord.title) && articles[locality].includes(localityRecord.citationId), 'Keep the TCSVT paper linked to the correct Scholar record.');
assert(!articles[locality].includes('contribution-marker'), 'The TCSVT paper is a regular collaboration.');
const horizonPrune = articles.findIndex(article => article.includes('https://arxiv.org/pdf/2612.21026'));
assert.deepEqual(displayedTopics[horizonPrune], ['Embodied AI'], 'HorizonPrune belongs to All and Embodied AI only.');
const displayTopicNames = ['MLLM & Agentic Systems', 'Multimodal Understanding & Generation', 'Embodied AI', 'Efficient AI'];
assert.deepEqual(displayTopicNames.map(topic => displayedTopics.filter(values => values.includes(topic)).length), [7, 8, 5, 1], 'Publication category memberships changed unexpectedly.');
assert.equal((html.match(/class="contribution-marker" title="Equal contribution"/g) || []).length, 10, 'Mark both first authors of each co-first-author work.');
const leaderImages = ['HiFOR.png', 'HorizonPrune.png'];
assert.equal((html.match(/class="contribution-marker" title="Project leader"/g) || []).length, leaderImages.length);
assert.equal((html.match(/class="project-leader"/g) || []).length, leaderImages.length);
for (const image of leaderImages) {
  const article = articles.find(article => article.includes(`src="Figures/${image}"`));
  assert(article?.includes('<b>Hongyu Qu</b><sup class="contribution-marker" title="Project leader">‡</sup>'), `Missing project leader marker on ${image}.`);
  assert(article.includes('class="project-leader"') && article.includes('‡</span> Project leader</span>'), `Missing project leader badge on ${image}.`);
}
assert(html.includes('<span class="contribution-symbol">†</span> Equal contribution'));
assert(html.includes('<span class="contribution-symbol">‡</span> Project leader'));
assert.equal((html.match(/class="paper-highlight"/g) || []).length, 1);
assert(articles.find(article => article.includes('src="Figures/TPAMI2026.png"')).includes('ESI Highly Cited Paper'), 'Highlight the specified TPAMI paper.');
const summary = html.match(/<div class="publication-summary">([\s\S]*?)<div class="filters"/)?.[1];
assert(summary && summary.includes('Accepted papers') && summary.includes('arXiv preprints are excluded'));
assert(summary.includes(`Google Scholar citations: ${scholar.citations}`) && summary.includes(`datetime="${scholar.checkedAt}"`));
const totals = [...summary.matchAll(/class="author-total">(\d+)<\/strong>.*?class="author-role">([^<]+)<\/span>.*?class="author-venues">([^<]+)<\/span>/g)];
assert.deepEqual(totals.map(match => match.slice(1)), [
  ['5', 'First author', 'TPAMI&nbsp;×1 · ICLR&nbsp;×2 · NeurIPS&nbsp;×1 · TMM&nbsp;×1'],
  ['5', 'Co-first author', 'ECCV&nbsp;×1 · ICML&nbsp;×1 · CVPR&nbsp;×1 · IJCAI&nbsp;×1 · TGRS&nbsp;×1']
], 'Check accepted first and co-first author totals and venues separately.');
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
  if (paper.titleUrl) assert.equal(new URL(paper.titleUrl).protocol, 'https:');
  await access(new URL('Figures/' + paper.image, root));
}
assert.equal(await readFile(new URL('dist/index.html', root), 'utf8'), html, 'Deployment output differs.');
console.log(`Passed: ${articles.length} selected publications from ${papers.length} records, Scholar citation badges, research filters, contribution markers, ESI highlight, local assets, section links, and deployment output.`);
