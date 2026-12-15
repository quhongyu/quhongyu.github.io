import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { normalizeTitle } from './update-citations.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const data = JSON.parse(await readFile(path.join(root, 'content/publications.json'), 'utf8'));
const profile = JSON.parse(await readFile(path.join(root, 'content/profile.json'), 'utf8'));
const scholar = JSON.parse(await readFile(path.join(root, 'content/scholar.json'), 'utf8'));
const citationRecords = new Map((scholar.papers || []).map(paper => [normalizeTitle(paper.title), paper]));
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const external = 'target="_blank" rel="noopener noreferrer"';
const newsDate = date => `${['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'Jun.', 'Jul.', 'Aug.', 'Sep.', 'Oct.', 'Nov.', 'Dec.'][Number(date.slice(5)) - 1]} ${date.slice(0, 4)}`;
const newsList = items => `<ul class="news-list">${items.map(item => `<li><time datetime="${item.date}">[${newsDate(item.date)}]</time><span>${item.text}</span></li>`).join('')}</ul>`;
const news = `<div class="news-scroll" tabindex="0" role="region" aria-label="News archive, scroll to read earlier updates">${newsList(profile.news)}</div>`;
const topicLabels = new Map([
  ['MLLM', 'MLLM & Agentic Systems'],
  ['Video Understanding (eg. Video LLM, Video Agent)', 'Multimodal Understanding & Generation']
]);
const topics = ['All', ...topicLabels.values(), 'Embodied AI'];
const filters = topics.map(topic => `<button class="filter" type="button" data-topic="${escape(topic)}" aria-pressed="${topic === 'All'}">${escape(topic)}</button>`).join('');
const authorPriority = paper => paper.authors.includes('<b>Hongyu Qu</b><sup>†</sup>') ? 1 : paper.authors.startsWith('<b>Hongyu Qu</b>') ? 0 : 2;
const isLeadContribution = paper => authorPriority(paper) < 2 || paper.projectRole === 'Project Leader';
const showInListedTopics = paper => isLeadContribution(paper) || paper.selected === true;
const selectedPapers = data.filter(paper => showInListedTopics(paper) || paper.topics.includes('MLLM'));
const publicationPriority = paper => authorPriority(paper) === 2 ? 3 : paper.status === 'preprint' ? 2 : authorPriority(paper);
const papers = [...selectedPapers].sort((a, b) => publicationPriority(a) - publicationPriority(b) || b.year - a.year).map(paper => {
  const venue = paper.venue.match(/<b>(.*?)<\/b>/)[1];
  const titleUrl = paper.titleUrl ?? paper.url;
  const title = titleUrl ? `<a href="${escape(titleUrl)}" ${external}>${escape(paper.title)}</a>` : escape(paper.title);
  const links = paper.url ? `<a href="${escape(paper.url)}" ${external} aria-label="Paper: ${escape(paper.title)}">[Paper]</a>` : '<span class="paper-pending">Paper link to be updated</span>';
  const contributionAuthors = paper.authors.replaceAll('<sup>†</sup>', '<sup class="contribution-marker" title="Equal contribution">†</sup>');
  const isProjectLeader = paper.projectRole === 'Project Leader';
  const authors = isProjectLeader ? contributionAuthors.replace('<b>Hongyu Qu</b>', '<b>Hongyu Qu</b><sup class="contribution-marker" title="Project leader">‡</sup>') : contributionAuthors;
  const displayTopics = (showInListedTopics(paper) ? paper.topics : ['MLLM']).map(topic => topicLabels.get(topic) || topic);
  const highlight = [
    paper.esiHighlyCited ? '<span class="paper-highlight">ESI Highly Cited Paper</span>' : '',
    isProjectLeader ? '<span class="project-leader" title="Hongyu Qu led this project"><span aria-hidden="true">‡</span> Project leader</span>' : ''
  ].join('');
  const citation = citationRecords.get(normalizeTitle(paper.title));
  const citationLink = citation && Number.isInteger(citation.citations) ? `<a class="paper-citations" href="${escape(citation.url)}" ${external} title="Google Scholar citations · Updated ${escape(citation.checkedAt)}" aria-label="${citation.citations} Google Scholar citations for ${escape(paper.title)}">Cited by <b>${citation.citations}</b></a>` : `<a class="paper-citations citation-pending" href="https://scholar.google.com/scholar?q=${escape(encodeURIComponent('"' + paper.title + '"'))}" ${external} title="View citations on Google Scholar; count not yet available">Citations ↗</a>`;
  return `<article class="paper" data-topics="${escape(JSON.stringify(displayTopics))}"><figure class="paper-image"><span class="badge${paper.status === 'preprint' ? ' badge-preprint' : ''}">${escape(venue)} ${paper.year}</span><img src="Figures/${escape(paper.image)}" alt="Overview of ${escape(paper.title)}" width="460" height="286" loading="lazy"></figure><div class="paper-text"><h3>${title}</h3><p class="authors">${authors}</p><p class="venue">${paper.venue}</p><div class="paper-links">${highlight}${links}${paper.code ? `<a href="${escape(paper.code)}" ${external}>[Code]</a>` : ''}${citationLink}</div></div></article>`;
}).join('\n');
const services = `<div class="services-grid">${Object.entries(profile.services).map(([heading, entries]) => `<div><h3>${escape(heading)}</h3><ul>${entries.map(entry => `<li>${escape(entry)}</li>`).join('')}</ul></div>`).join('')}</div>`;
const template = await readFile(path.join(root, 'index.template.html'), 'utf8');
const accepted = selectedPapers.filter(paper => paper.status !== 'preprint');
const firstAuthor = accepted.filter(paper => authorPriority(paper) === 0);
const coFirstAuthor = accepted.filter(paper => authorPriority(paper) === 1);
const venueCounts = entries => {
  const counts = new Map();
  for (const paper of entries) {
    const venue = paper.venue.match(/<b>(.*?)<\/b>/)[1];
    counts.set(venue, (counts.get(venue) || 0) + 1);
  }
  return [...counts].map(([venue, count]) => `${escape(venue)}&nbsp;×${count}`).join(' · ');
};
const authorCount = (label, entries) => `<li><strong class="author-total">${entries.length}</strong> <span><span class="author-role">${label}</span> <span class="author-venues">${venueCounts(entries)}</span></span></li>`;
const authorCounts = authorCount('First author', firstAuthor) + authorCount('Co-first author', coFirstAuthor);
const scholarStats = `<a href="${escape(scholar.url)}" ${external}>Google Scholar citations: ${scholar.citations}</a> <span>(updated <time datetime="${escape(scholar.checkedAt)}">${escape(scholar.checkedAt)}</time>)</span>`;
const html = template.replace('{{NEWS}}', news).replace('{{FILTERS}}', filters).replace('{{PUBLICATIONS}}', papers).replace('{{SERVICES}}', services).replace('{{SCHOLAR_STATS}}', scholarStats).replace('{{AUTHORSHIP_COUNTS}}', authorCounts).replaceAll('{{PUBLICATION_COUNT}}', selectedPapers.length);
await writeFile(path.join(root, 'index.html'), html);
await mkdir(path.join(root, 'dist'), { recursive: true });
await writeFile(path.join(root, 'dist/index.html'), html);
for (const dir of ['assets', 'Figures']) await cp(path.join(root, dir), path.join(root, 'dist', dir), { recursive: true });
await cp(path.join(root, '.nojekyll'), path.join(root, 'dist/.nojekyll'));
console.log(`Built ${selectedPapers.length} selected publications from ${data.length} records to index.html and dist/.`);
