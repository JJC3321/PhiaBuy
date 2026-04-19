const SOCIAL_MEDIA_DOMAINS = [
  'twitter.com', 'x.com',
  'instagram.com',
  'tiktok.com',
  'reddit.com',
  'facebook.com', 'fb.com',
  'threads.net',
  'pinterest.com',
  'tumblr.com',
  'youtube.com', 'youtu.be',
];

/**
 * Check if a URL is a social media site.
 * Used to adjust context sent to the Zo shop agent.
 */
export function isSocialMediaPage(url: string): boolean {
  try {
    const hostname = new URL(url).hostname.replace(/^www\./, '');
    return SOCIAL_MEDIA_DOMAINS.some((d) => hostname === d || hostname.endsWith('.' + d));
  } catch {
    return false;
  }
}
