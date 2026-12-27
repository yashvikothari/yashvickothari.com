import { getCollection } from 'astro:content';
import manualPosts from '../data/manual-posts.json';
import syncedPosts from '../data/synced-posts.json';
import type { Writing } from './types';

export const writingSources = [
  'All',
  'AWS Builder Center',
  'Dev.to',
  'Hashnode',
  'Medium',
  'LinkedIn',
  'Original',
] as const;

type LoosePost = {
  title?: string;
  description?: string;
  pubDate?: string;
  url?: string;
  source?: string;
  tags?: string[];
};

function stamp(value: string): number {
  const time = Date.parse(value);
  return Number.isNaN(time) ? 0 : time;
}

function normalize(post: LoosePost, fallbackSource: string): Writing | null {
  if (!post.title || !post.url || !post.pubDate) return null;
  const source = post.source || fallbackSource;
  if (!source) return null;
  const href = post.url.trim();
  return {
    title: post.title,
    description: post.description ?? '',
    pubDate: post.pubDate,
    href,
    external: /^https?:\/\//i.test(href),
    source,
    tags: Array.isArray(post.tags) ? post.tags : [],
  };
}

export async function getWriting(): Promise<Writing[]> {
  const localEntries = await getCollection('blog', ({ data }) => data.draft !== true);
  const local: Writing[] = localEntries.map((entry) => ({
    title: entry.data.title,
    description: entry.data.description,
    pubDate: entry.data.pubDate.toISOString(),
    href: `/blog/${entry.id}/`,
    external: false,
    source: 'Original',
    tags: entry.data.tags,
  }));

  const manual = (manualPosts as LoosePost[])
    .map((post) => normalize(post, ''))
    .filter((post): post is Writing => post !== null);
  const synced = (syncedPosts as LoosePost[])
    .map((post) => normalize(post, ''))
    .filter((post): post is Writing => post !== null);

  return [...local, ...manual, ...synced].sort(
    (a, b) => stamp(b.pubDate) - stamp(a.pubDate) || a.title.localeCompare(b.title),
  );
}
