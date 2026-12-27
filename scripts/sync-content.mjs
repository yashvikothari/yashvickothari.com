import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const outFile = fileURLToPath(new URL('../src/data/synced-posts.json', import.meta.url));
const timeoutMs = 12000;
const managedSources = ['Dev.to', 'Hashnode', 'Medium'];
const userAgent = 'Mozilla/5.0 (compatible; YashviSync/1.0; +https://yashvickothari.com)';

async function fetchWithTimeout(url, options = {}) {
  let lastError;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          'user-agent': userAgent,
          accept: 'application/json, application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
          ...(options.headers ?? {}),
        },
      });
      if (!response.ok) {
        const error = new Error(`${url} returned ${response.status}`);
        if (response.status !== 429 && response.status < 500) throw error;
        lastError = error;
      } else {
        return response;
      }
    } catch (error) {
      if (lastError && error === lastError) {
        // Status errors already recorded.
      } else if (error instanceof Error && /returned [45]\d\d/.test(error.message) && !error.message.includes('429')) {
        throw error;
      } else {
        lastError = error;
      }
    }
    if (attempt === 2) throw lastError;
  }
  throw lastError ?? new Error(`Failed to fetch ${url}`);
}

async function readExisting() {
  try {
    const raw = await readFile(outFile, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item === 'object') : [];
  } catch (error) {
    if (error && error.code === 'ENOENT') return [];
    console.error(`Could not read existing synced posts, starting from the managed sources only: ${error.message}`);
    return [];
  }
}

function decodeEntities(value) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function textContent(value) {
  const cdata = value.match(/<!\[CDATA\[([\s\S]*?)\]\]>/);
  const raw = cdata ? cdata[1] : value;
  return decodeEntities(raw.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
}

function field(block, tag) {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  return match ? textContent(match[1]) : '';
}

function blurb(value) {
  const clean = textContent(value);
  if (clean.length <= 220) return clean;
  const cut = clean.slice(0, 217).replace(/\s+\S*$/, '');
  return `${cut}...`;
}

function toIso(value) {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return value;
  return new Date(time).toISOString();
}

function canonicalUrl(url) {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    parsed.hash = '';
    for (const key of [...parsed.searchParams.keys()]) {
      if (key.startsWith('utm_') || key === 'source' || key === 'gi') {
        parsed.searchParams.delete(key);
      }
    }
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

function tagsFrom(value) {
  if (Array.isArray(value)) return value.map((tag) => String(tag).trim()).filter(Boolean);
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
  }
  return [];
}

function extractUrl(block) {
  const links = [...block.matchAll(/<link\b([^>]*?)\/?>/gi)];
  let fallback = '';
  for (const link of links) {
    const attrs = link[1] ?? '';
    const href = attrs.match(/\bhref=["']([^"']+)["']/i);
    if (!href) continue;
    const rel = attrs.match(/\brel=["']([^"']+)["']/i);
    if (!rel || /(^|\s)alternate(\s|$)/i.test(rel[1])) return href[1];
    if (!fallback) fallback = href[1];
  }
  if (fallback) return fallback;
  const simple = block.match(/<link>([\s\S]*?)<\/link>/i);
  if (simple) return textContent(simple[1]);
  const guid = field(block, 'guid');
  return guid.startsWith('http') ? guid : '';
}

function itemToPost(block, source) {
  const title = field(block, 'title');
  const url = canonicalUrl(extractUrl(block));
  if (!title || !url) return null;
  const published =
    field(block, 'pubDate') ||
    field(block, 'published') ||
    field(block, 'updated') ||
    field(block, 'dc:date');
  const tags = [...block.matchAll(/<category\b[^>]*>([\s\S]*?)<\/category>/gi)]
    .map((match) => textContent(match[1]))
    .filter(Boolean);
  return {
    title,
    description: blurb(field(block, 'description') || field(block, 'summary') || field(block, 'content:encoded')),
    pubDate: published ? toIso(published) : '',
    url,
    source,
    tags,
  };
}

function parseFeed(xml, source) {
  if (!/<(rss|feed)\b/i.test(xml)) {
    throw new Error(`${source} did not return a feed`);
  }
  const blocks = [];
  for (const match of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) blocks.push(match[1]);
  if (blocks.length === 0) {
    for (const match of xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)) blocks.push(match[1]);
  }
  return blocks.map((block) => itemToPost(block, source)).filter(Boolean);
}

async function fetchRss(url, source) {
  const response = await fetchWithTimeout(url);
  const xml = await response.text();
  return parseFeed(xml, source);
}

async function fetchDevto() {
  const posts = [];
  for (let page = 1; page <= 5; page += 1) {
    const response = await fetchWithTimeout(
      `https://dev.to/api/articles?username=yashvikothari&per_page=100&page=${page}`,
    );
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error('Dev.to payload was not a list');
    if (data.length === 0) break;
    for (const article of data) {
      const url = canonicalUrl(article.url ?? article.canonical_url ?? '');
      if (!article.title || !url) continue;
      posts.push({
        title: String(article.title),
        description: typeof article.description === 'string' ? article.description : '',
        pubDate: article.published_at ? toIso(article.published_at) : '',
        url,
        source: 'Dev.to',
        tags: tagsFrom(article.tag_list),
      });
    }
    if (data.length < 100) break;
  }
  return posts;
}

async function fetchHashnodeGraphql() {
  const token = process.env.HASHNODE_TOKEN;
  const response = await fetchWithTimeout('https://gql.hashnode.com', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: token } : {}),
    },
    body: JSON.stringify({
      query: `query SyncPosts($username: String!) {
        user(username: $username) {
          posts(page: 1, pageSize: 20) {
            nodes {
              title
              brief
              url
              publishedAt
              tags { name }
            }
          }
        }
      }`,
      variables: { username: 'yashvikothari' },
    }),
  });
  const payload = await response.json();
  if (payload.errors?.length) {
    throw new Error(payload.errors[0]?.message || 'Hashnode GraphQL error');
  }
  const nodes = payload.data?.user?.posts?.nodes ?? payload.data?.user?.posts?.edges;
  if (!Array.isArray(nodes)) throw new Error('Hashnode GraphQL returned no post list');
  return nodes
    .map((node) => node?.node ?? node)
    .map((node) => {
      const url = canonicalUrl(node?.url ?? '');
      if (!node?.title || !url) return null;
      return {
        title: String(node.title),
        description: typeof node.brief === 'string' ? node.brief : '',
        pubDate: node.publishedAt ? toIso(node.publishedAt) : '',
        url,
        source: 'Hashnode',
        tags: tagsFrom((node.tags ?? []).map((tag) => tag?.name).filter(Boolean)),
      };
    })
    .filter(Boolean);
}

async function fetchHashnode() {
  const failures = [];
  try {
    return await fetchHashnodeGraphql();
  } catch (error) {
    failures.push(error.message);
  }
  const feeds = [
    'https://hashnode.com/@yashvikothari/rss',
    'https://yashvikothari.hashnode.dev/rss.xml',
  ];
  for (const feed of feeds) {
    try {
      return await fetchRss(feed, 'Hashnode');
    } catch (error) {
      failures.push(error.message);
    }
  }
  throw new Error(failures.join(' | '));
}

async function fetchMedium() {
  return fetchRss('https://medium.com/feed/@yashvikothari', 'Medium');
}

function stamp(value) {
  const time = Date.parse(value ?? '');
  return Number.isNaN(time) ? 0 : time;
}

function collapse(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function oneLine(value, max) {
  const clean = collapse(value);
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 3).replace(/\s+\S*$/, '')}...`;
}

function dedupe(posts) {
  const seen = new Set();
  const unique = [];
  for (const post of posts) {
    const url = canonicalUrl(post.url ?? '');
    if (!post.title || !url || seen.has(url)) continue;
    seen.add(url);
    unique.push({
      title: collapse(post.title),
      description: oneLine(post.description, 220),
      pubDate: typeof post.pubDate === 'string' ? post.pubDate : '',
      url,
      source: String(post.source),
      tags: tagsFrom(post.tags),
    });
  }
  unique.sort((a, b) => stamp(b.pubDate) - stamp(a.pubDate) || a.title.localeCompare(b.title));
  return unique;
}

const sources = [
  { name: 'Dev.to', fetch: fetchDevto },
  { name: 'Hashnode', fetch: fetchHashnode },
  { name: 'Medium', fetch: fetchMedium },
];

const existing = await readExisting();
const next = existing.filter((post) => !managedSources.includes(post.source));

for (const source of sources) {
  try {
    const posts = await source.fetch();
    console.log(`${source.name}: ${posts.length} posts`);
    next.push(...posts);
  } catch (error) {
    const kept = existing.filter((post) => post.source === source.name);
    console.error(`${source.name}: failed, preserved ${kept.length}. ${error.message}`);
    next.push(...kept);
  }
}

const deduped = dedupe(next);
await writeFile(outFile, `${JSON.stringify(deduped, null, 2)}\n`, 'utf8');
console.log(`Wrote ${deduped.length} posts to src/data/synced-posts.json`);
