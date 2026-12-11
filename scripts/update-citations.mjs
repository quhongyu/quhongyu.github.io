import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const decode = value => value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (_, entity) => {
  if (entity[0] === '#') return String.fromCodePoint(parseInt(entity.slice(entity[1].toLowerCase() === 'x' ? 2 : 1), entity[1].toLowerCase() === 'x' ? 16 : 10));
  return { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' }[entity.toLowerCase()];
});
const text = value => decode(value.replace(/<[^>]*>/g, '')).trim();
const attrs = value => Object.fromEntries([...value.matchAll(/([\w-]+)\s*=\s*(["'])(.*?)\2/gs)].map(match => [match[1], decode(match[3])]));
const hasClass = (attributes, name) => (attributes.class || '').split(/\s+/).includes(name);
export const normalizeTitle = title => text(title).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');

export function parseScholar(html, profileUrl) {
  const profile = new URL(profileUrl);
  const user = profile.searchParams.get('user');
  if (!user || !/id=["']gsc_prf_in["']/.test(html)) throw new Error('Scholar profile was not returned; keeping the previous citation data.');
  const rows = [];
  for (const match of html.matchAll(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/g)) {
    if (!hasClass(attrs(match[1]), 'gsc_a_tr')) continue;
    const anchors = [...match[2].matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(a => ({ ...attrs(a[1]), text: text(a[2]) }));
    const paper = anchors.find(a => hasClass(a, 'gsc_a_at'));
    const count = anchors.find(a => hasClass(a, 'gsc_a_ac'));
    if (!paper || !count || !/^(\d[\d,]*)?$/.test(count.text)) throw new Error('Unrecognized Scholar publication row; keeping the previous citation data.');
    const detail = new URL(paper.href, profile.origin);
    const citationId = detail.searchParams.get('citation_for_view');
    if (!citationId?.startsWith(`${user}:`)) throw new Error('Scholar profile ID mismatch.');
    const citedBy = count.href ? new URL(count.href, profile.origin) : detail;
    if (citedBy.origin !== profile.origin || !['/scholar', '/citations'].includes(citedBy.pathname)) throw new Error('Unexpected Scholar citation link.');
    rows.push({ title: paper.text, citationId, citations: Number(count.text.replaceAll(',', '') || 0), url: citedBy.href });
  }
  const table = html.match(/<table\b[^>]*id=["']gsc_rsb_st["'][^>]*>([\s\S]*?)<\/table>/)?.[1];
  const totalCell = table && [...table.matchAll(/<td\b([^>]*)>([\s\S]*?)<\/td>/g)].find(cell => hasClass(attrs(cell[1]), 'gsc_rsb_std'));
  const total = totalCell && text(totalCell[2]).replaceAll(',', '');
  if (rows.length < 5 || !/^\d+$/.test(total || '') || new Set(rows.map(row => row.citationId)).size !== rows.length) {
    throw new Error('Incomplete or invalid Scholar profile; keeping the previous citation data.');
  }
  return { citations: Number(total), rows };
}

export function parseSerpApi(payload, profileUrl) {
  const user = new URL(profileUrl).searchParams.get('user');
  const citations = payload.cited_by?.table?.find(entry => entry.citations)?.citations?.all;
  if (payload.error || payload.search_metadata?.status !== 'Success' || payload.search_parameters?.author_id !== user || !Number.isInteger(citations) || citations < 0 || !Array.isArray(payload.articles)) {
    throw new Error('Invalid or unsuccessful Scholar API response; keeping the previous citation data.');
  }
  const rows = [];
  for (const article of payload.articles) {
    if (!article.title || !article.citation_id?.startsWith(`${user}:`)) throw new Error('Scholar API publication ID mismatch.');
    // Empty API counts are unknown, not an asserted zero. Keep any cached value.
    const rawCount = article.cited_by?.value;
    if (rawCount === undefined || rawCount === null || rawCount === '') continue;
    const count = typeof rawCount === 'string' && /^\d+(?:,\d{3})*$/.test(rawCount) ? Number(rawCount.replaceAll(',', '')) : rawCount;
    if (!Number.isSafeInteger(count) || count < 0) throw new Error(`Invalid Scholar API citation count for ${article.title}.`);
    const detail = new URL(profileUrl);
    detail.searchParams.set('view_op', 'view_citation');
    detail.searchParams.set('citation_for_view', article.citation_id);
    const link = new URL(article.cited_by.link || article.link || detail.href);
    if (link.origin !== 'https://scholar.google.com' || !['/scholar', '/citations'].includes(link.pathname)) throw new Error('Unexpected Scholar API citation link.');
    rows.push({ title: article.title, citationId: article.citation_id, citations: count, url: link.href });
  }
  if (rows.length < 5 || new Set(rows.map(row => row.citationId)).size !== rows.length) throw new Error('Incomplete Scholar API response; keeping the previous citation data.');
  return { citations, rows };
}

export function refreshCitations(previous, publications, profile, checkedAt) {
  if (profile.citations < previous.citations / 2) throw new Error('Scholar total dropped by more than half; keeping the previous citation data for review.');
  const warnings = [];
  const papers = [];
  let matched = 0;
  for (const paper of publications) {
    const old = previous.papers?.find(entry => normalizeTitle(entry.title) === normalizeTitle(paper.title));
    const citationId = paper.scholarId || old?.citationId;
    let matches = citationId ? profile.rows.filter(row => row.citationId === citationId) : [];
    if (!matches.length) {
      const titles = [paper.title, ...(paper.scholarAliases || [])].map(normalizeTitle);
      matches = profile.rows.filter(row => titles.includes(normalizeTitle(row.title)));
    }
    if (matches.length !== 1) {
      warnings.push(`${matches.length ? 'Ambiguous' : 'Unmatched'} Scholar entry: ${paper.title}`);
      if (old) papers.push({ ...old, title: paper.title });
      continue;
    }
    const row = matches[0];
    if (old?.citations > 10 && row.citations < old.citations / 2) {
      warnings.push(`Large citation decrease; retained previous value: ${paper.title}`);
      papers.push({ ...old, title: paper.title });
      continue;
    }
    matched++;
    papers.push({ title: paper.title, citationId: row.citationId, citations: row.citations, url: row.url, checkedAt });
  }
  if (matched < Math.min(5, publications.length)) throw new Error('Too few publications matched; keeping the previous citation data.');
  return { data: { citations: profile.citations, checkedAt, url: previous.url, papers }, matched, warnings };
}

async function main() {
  const previous = JSON.parse(await readFile(path.join(root, 'content/scholar.json'), 'utf8'));
  const publications = JSON.parse(await readFile(path.join(root, 'content/publications.json'), 'utf8'));
  const fixture = process.argv.indexOf('--html');
  let profile;
  if (fixture !== -1) {
    profile = parseScholar(await readFile(path.resolve(process.argv[fixture + 1]), 'utf8'), previous.url);
  } else if (process.env.SERPAPI_KEY) {
    const url = new URL('https://serpapi.com/search.json');
    url.search = new URLSearchParams({ engine: 'google_scholar_author', author_id: new URL(previous.url).searchParams.get('user'), hl: 'en', num: '100', api_key: process.env.SERPAPI_KEY }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error(`Scholar API HTTP ${response.status}; check SERPAPI_KEY and the account quota. Previous data was preserved.`);
    profile = parseSerpApi(await response.json(), previous.url);
  } else {
    const url = new URL(previous.url);
    url.searchParams.set('cstart', '0');
    url.searchParams.set('pagesize', '100');
    const response = await fetch(url, { headers: { 'Accept-Language': 'en-US,en;q=0.9' }, signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`Scholar HTTP ${response.status}; keeping the previous citation data.`);
    profile = parseScholar(await response.text(), previous.url);
  }
  const checkedAt = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' });
  const result = refreshCitations(previous, publications, profile, checkedAt);
  for (const warning of result.warnings) console.warn(warning);
  await writeFile(path.join(root, 'content/scholar.json'), JSON.stringify(result.data, null, 2) + '\n');
  console.log(`Updated ${result.matched}/${publications.length} publications from Google Scholar (${result.data.citations} total citations, ${checkedAt}).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
