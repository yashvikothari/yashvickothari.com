export function formatDate(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return typeof value === 'string' ? value : '';
  }
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function filled(value: string | undefined | null): boolean {
  return Boolean(value && value.trim());
}

export function isExternalLink(url: string): boolean {
  return /^https?:\/\//i.test(url);
}
