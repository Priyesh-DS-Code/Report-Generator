import {
  extractCleanDomain,
  extractTopicKeywords,
  rankAndMatchRealSources,
  reconstructOpenAlexAbstract,
  sanitizeReferenceUrl,
  stripXmlSnippet,
  type RealPlagiarismSourceCandidate,
  type RetrievedWebSource,
} from '../src/utils/plagiarismMatcher.js';

export class PlagiarismApiError extends Error {
  statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'PlagiarismApiError';
    this.statusCode = statusCode;
  }
}

const REQUEST_HEADERS = {
  Accept: 'application/json',
  'User-Agent': 'DrillBitSimilarityStudio/1.0 (Academic Report Verification)',
};

// Known academic publisher -> canonical publisher domain mapping for Crossref DOI records
const PUBLISHER_DOMAIN_MAP: Array<[RegExp, string]> = [
  [/elsevier/i, 'sciencedirect.com'],
  [/springer/i, 'link.springer.com'],
  [/wiley/i, 'onlinelibrary.wiley.com'],
  [/ieee|institute of electrical/i, 'ieeexplore.ieee.org'],
  [/mdpi/i, 'mdpi.com'],
  [/taylor\s*&\s*francis|informa/i, 'tandfonline.com'],
  [/frontiers/i, 'frontiersin.org'],
  [/nature/i, 'nature.com'],
  [/sage/i, 'journals.sagepub.com'],
  [/oxford university press/i, 'academic.oup.com'],
  [/cambridge university press/i, 'cambridge.org'],
  [/american chemical society/i, 'pubs.acs.org'],
  [/royal society of chemistry/i, 'pubs.rsc.org'],
  [/plos|public library of science/i, 'journals.plos.org'],
  [/association for computing machinery|\bacm\b/i, 'dl.acm.org'],
  [/iop publishing/i, 'iopscience.iop.org'],
  [/hindawi/i, 'hindawi.com'],
  [/bmj/i, 'bmj.com'],
  [/american geophysical union/i, 'agupubs.onlinelibrary.wiley.com'],
  [/trans tech/i, 'scientific.net'],
  [/american society of agricultural/i, 'elibrary.asabe.org'],
  [/american society of agronomy|crop science/i, 'acsess.onlinelibrary.wiley.com'],
  [/wolters kluwer|lippincott/i, 'journals.lww.com'],
  [/emerald/i, 'emerald.com'],
  [/de gruyter/i, 'degruyter.com'],
  [/world scientific/i, 'worldscientific.com'],
  [/bentham/i, 'eurekaselect.com'],
  [/igi global/i, 'igi-global.com'],
  [/scielo/i, 'scielo.org'],
];

const IGNORED_RESOLVER_HOSTS = new Set([
  'doi.org',
  'dx.doi.org',
  'hdl.handle.net',
  'crossref.org',
]);

function mapPublisherToDomain(publisher: string | undefined): string {
  const pub = String(publisher || '').trim();
  if (!pub) return '';
  for (const [pattern, domain] of PUBLISHER_DOMAIN_MAP) {
    if (pattern.test(pub)) return domain;
  }
  return '';
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 5500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      headers: REQUEST_HEADERS,
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface OpenAlexLocation {
  landing_page_url?: string | null;
  pdf_url?: string | null;
  source?: {
    display_name?: string;
    type?: string;
    host_organization_name?: string;
  } | null;
}

interface OpenAlexWork {
  title?: string;
  primary_location?: OpenAlexLocation | null;
  locations?: OpenAlexLocation[] | null;
  abstract_inverted_index?: Record<string, number[]> | null;
}

async function searchOpenAlex(query: string, page = 1, perPage = 25): Promise<RetrievedWebSource[]> {
  const cleanQuery = query.trim().slice(0, 180);
  if (!cleanQuery) return [];

  const apiUrl =
    `https://api.openalex.org/works?search=${encodeURIComponent(cleanQuery)}` +
    `&page=${page}&per-page=${perPage}` +
    `&select=title,primary_location,locations,abstract_inverted_index`;

  const data = await fetchJsonWithTimeout<{ results?: OpenAlexWork[] }>(apiUrl, 5500);
  const works = Array.isArray(data?.results) ? data.results : [];
  const results: RetrievedWebSource[] = [];

  for (const work of works) {
    const title = String(work.title || '').replace(/\s+/g, ' ').trim();
    if (isJunkSupplementaryTitle(title)) continue;
    const abstractText = reconstructOpenAlexAbstract(work.abstract_inverted_index);
    const locations = [work.primary_location, ...(work.locations || [])].filter(
      (loc): loc is OpenAlexLocation => Boolean(loc)
    );

    let addedForWork = 0;
    for (const loc of locations) {
      const candidateUrls = [loc.landing_page_url, loc.pdf_url].filter(
        (u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u)
      );
      for (const rawUrl of candidateUrls) {
        const domain = extractCleanDomain(rawUrl);
        if (!domain || IGNORED_RESOLVER_HOSTS.has(domain)) continue;
        const safeUrl = sanitizeReferenceUrl(rawUrl);
        const srcType = loc.source?.type?.toLowerCase();
        results.push({
          domain,
          url: safeUrl,
          title,
          abstractText,
          sourceTypeHint:
            srcType === 'journal' || srcType === 'ebook platform'
              ? 'Publication'
              : srcType === 'repository'
                ? 'Internet Data'
                : undefined,
        });
        addedForWork += 1;
        if (addedForWork >= 2) break;
      }
      if (addedForWork >= 2) break;
    }

    // Fallback to publisher mapping if all URLs were doi.org redirects
    if (addedForWork === 0) {
      const hostOrg = work.primary_location?.source?.host_organization_name;
      const mappedDomain = mapPublisherToDomain(hostOrg);
      if (mappedDomain) {
        results.push({
          domain: mappedDomain,
          url: sanitizeReferenceUrl(work.primary_location?.landing_page_url || undefined),
          title,
          abstractText,
          sourceTypeHint: 'Publication',
        });
      }
    }
  }

  return results;
}

interface CrossrefItem {
  title?: string[];
  URL?: string;
  publisher?: string;
  abstract?: string;
  link?: Array<{ URL?: string }>;
}

async function searchCrossref(query: string, rows = 20, offset = 0): Promise<RetrievedWebSource[]> {
  const cleanQuery = query.trim().slice(0, 180);
  if (!cleanQuery) return [];

  const apiUrl =
    `https://api.crossref.org/works?query=${encodeURIComponent(cleanQuery)}` +
    `&rows=${rows}&offset=${offset}&select=title,URL,publisher,abstract,link`;

  const data = await fetchJsonWithTimeout<{ message?: { items?: CrossrefItem[] } }>(apiUrl, 5500);
  const items = Array.isArray(data?.message?.items) ? data.message.items : [];
  const results: RetrievedWebSource[] = [];

  for (const item of items) {
    const title = Array.isArray(item.title) ? String(item.title[0] || '').trim() : '';
    if (isJunkSupplementaryTitle(title)) continue;
    const abstractText = stripXmlSnippet(item.abstract);

    // Prefer direct publisher link URLs over doi.org redirects
    let chosenDomain = '';
    let chosenUrl: string | undefined;

    if (Array.isArray(item.link)) {
      for (const l of item.link) {
        if (!l?.URL) continue;
        const d = extractCleanDomain(l.URL);
        if (d && !IGNORED_RESOLVER_HOSTS.has(d)) {
          chosenDomain = d;
          chosenUrl = sanitizeReferenceUrl(l.URL);
          break;
        }
      }
    }

    if (!chosenDomain) {
      const mapped = mapPublisherToDomain(item.publisher);
      if (mapped) {
        chosenDomain = mapped;
        chosenUrl = sanitizeReferenceUrl(item.URL) || `https://${mapped}`;
      }
    }

    if (!chosenDomain) continue;
    results.push({
      domain: chosenDomain,
      url: chosenUrl,
      title,
      abstractText,
      sourceTypeHint: 'Publication',
    });
  }

  return results;
}

interface WikipediaSearchItem {
  title?: string;
  snippet?: string;
}

async function searchWikipedia(query: string): Promise<RetrievedWebSource[]> {
  const cleanQuery = query.trim().slice(0, 140);
  if (!cleanQuery) return [];

  const apiUrl =
    `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanQuery)}` +
    `&srlimit=4&format=json`;

  const data = await fetchJsonWithTimeout<{
    query?: { search?: WikipediaSearchItem[] };
  }>(apiUrl, 5500);
  const items = Array.isArray(data?.query?.search) ? data.query.search : [];
  if (items.length === 0) return [];

  const combinedTitle = items.map((i) => i.title).filter(Boolean).join(' · ');
  const combinedSnippets = items.map((i) => stripXmlSnippet(i.snippet)).join(' ');
  const topSlug = encodeURIComponent(String(items[0].title || '').replace(/\s+/g, '_'));

  return [
    {
      domain: 'en.wikipedia.org',
      url: topSlug ? `https://en.wikipedia.org/wiki/${topSlug}` : 'https://en.wikipedia.org',
      title: combinedTitle || cleanQuery,
      abstractText: combinedSnippets,
      sourceTypeHint: 'Internet Data',
    },
  ];
}

const GENERIC_TITLE_TOKENS = new Set([
  'paper',
  'rewive',
  'review',
  'document',
  'report',
  'thesis',
  'dissertation',
  'assignment',
  'manuscript',
  'article',
  'final',
  'draft',
  'copy',
  'file',
  'untitled',
  'sample',
  'updated',
  'edited',
  'submission',
  'version',
  'new',
  'doc',
  'docx',
  'pdf',
]);

function isJunkSupplementaryTitle(title: string): boolean {
  const t = String(title || '').trim();
  if (!t) return true;
  if (/\.(docx?|pdf|xlsx?|pptx?|zip|csv|txt)\b/i.test(t)) return true;
  if (/^(?:supplementary|supporting)\s+(?:information|material|materials|data|file|files|document|table|tables|figure|figures)/i.test(t)) {
    return true;
  }
  if (/^supp\d*[-_\s]/i.test(t)) return true;
  if (/^final version of paper/i.test(t)) return true;
  return false;
}

function cleanDocumentTitleForQuery(rawTitle: string): string {
  const withoutExt = String(rawTitle || '')
    .replace(/\.(docx?|pdf|rtf|txt|odt)$/i, '')
    .replace(/[_+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!withoutExt) return '';

  const words = withoutExt
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ''))
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !/^v\d+$/i.test(w));

  const meaningful = words.filter((w) => !GENERIC_TITLE_TOKENS.has(w));
  if (meaningful.length < 3) return '';
  return withoutExt.slice(0, 140);
}

function buildSearchQueries(title: string, paragraphs: string[]): string[] {
  const queries: string[] = [];
  const cleanTitle = cleanDocumentTitleForQuery(title);
  const keywords = extractTopicKeywords(cleanTitle, paragraphs, 14);

  if (cleanTitle.length >= 12) {
    queries.push(cleanTitle);
  }
  if (keywords.length >= 4) {
    queries.push(keywords.slice(0, 6).join(' '));
  }
  if (keywords.length >= 8) {
    queries.push(keywords.slice(3, 10).join(' '));
  }
  // Pick distinctive technical body sentences for deeper topic diversity
  if (paragraphs.length >= 1) {
    const firstParaKeywords = extractTopicKeywords('', [paragraphs[0]], 6);
    if (firstParaKeywords.length >= 3) {
      queries.push(firstParaKeywords.join(' '));
    }
  }
  if (paragraphs.length >= 2) {
    const midPara = paragraphs[Math.min(paragraphs.length - 1, Math.floor(paragraphs.length / 2))];
    const paraKeywords = extractTopicKeywords('', [midPara], 6);
    if (paraKeywords.length >= 3) {
      queries.push(paraKeywords.join(' '));
    }
  }

  return Array.from(new Set(queries.filter((q) => q.trim().length >= 4)));
}

/**
 * Queries real live academic & web publication indexes (OpenAlex, Crossref, Wikipedia)
 * for THIS specific report's subject matter and computes real textual overlap plagiarism
 * matches against the manuscript's body paragraphs.
 */
export async function analyzeRealPlagiarism(params: {
  title: string;
  paragraphs: string[];
  targetSourceCount: number;
  excludeDomains: string[];
}): Promise<{ sources: RealPlagiarismSourceCandidate[]; groundedCount: number }> {
  const safeCount = Math.max(1, Math.min(14, Math.round(params.targetSourceCount || 8)));
  const queries = buildSearchQueries(params.title, params.paragraphs);
  if (queries.length === 0) {
    throw new PlagiarismApiError(400, 'Provide a report title or body text to scan.');
  }

  const primaryQuery = queries[0];
  const secondaryQuery = queries[1] || primaryQuery;
  const tertiaryQuery = queries[2] || secondaryQuery;

  // Shift pagination page when many domains are already excluded so repeated "+ Add Source"
  // clicks keep discovering brand-new real report-related websites!
  const pageOffset = Math.floor(params.excludeDomains.length / 8) + 1;

  const batches = await Promise.all([
    searchOpenAlex(primaryQuery, pageOffset, 25),
    searchOpenAlex(secondaryQuery, pageOffset, 20),
    searchCrossref(primaryQuery, 20, (pageOffset - 1) * 15),
    searchWikipedia(secondaryQuery),
  ]);

  let combined: RetrievedWebSource[] = batches.flat();

  // If the user already has many sources and we need even more fresh unique domains,
  // run a second wave on the tertiary query + next OpenAlex page.
  let ranked = rankAndMatchRealSources(
    combined,
    params.paragraphs,
    params.excludeDomains,
    safeCount + 6
  );

  if (ranked.length < safeCount) {
    const extraBatches = await Promise.all([
      searchOpenAlex(tertiaryQuery, pageOffset + 1, 25),
      searchCrossref(secondaryQuery, 25, pageOffset * 15),
    ]);
    combined = [...combined, ...extraBatches.flat()];
    ranked = rankAndMatchRealSources(
      combined,
      params.paragraphs,
      params.excludeDomains,
      safeCount + 6
    );
  }

  if (ranked.length === 0) {
    throw new PlagiarismApiError(
      502,
      'No additional unique matching websites were found for this report right now. Please try refining the title or body text.'
    );
  }

  return {
    sources: ranked,
    groundedCount: combined.length,
  };
}

/**
 * Fetches `count` brand-new, unique websites specifically related to this report,
 * strictly excluding all `existingDomains` currently listed on Page 2.
 */
export async function suggestAdditionalReportSources(params: {
  title: string;
  paragraphs: string[];
  existingDomains: string[];
  count: number;
}): Promise<{ sources: RealPlagiarismSourceCandidate[]; groundedCount: number }> {
  const safeCount = Math.max(1, Math.min(10, Math.round(params.count || 1)));
  const fetchCount = Math.min(14, Math.max(safeCount + 4, 6));
  return analyzeRealPlagiarism({
    title: params.title,
    paragraphs: params.paragraphs,
    targetSourceCount: fetchCount,
    excludeDomains: params.existingDomains,
  });
}
