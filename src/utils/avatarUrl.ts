const GOOGLE_IMAGE_HOST = /(^|\.)googleusercontent\.com$/i;
const GOOGLE_AVATAR_SIZE = 512;

/**
 * Requests a display-sized image from Google profile photo URLs. Other providers
 * may use different URL rules, so their URLs are returned unchanged.
 */
export function getAvatarImageUrl(avatarUrl: string | null | undefined): string | null {
  if (!avatarUrl?.trim()) return null;

  try {
    const url = new URL(avatarUrl);
    if (url.protocol !== 'https:' || !GOOGLE_IMAGE_HOST.test(url.hostname)) {
      return avatarUrl;
    }

    let changed = false;
    if (url.searchParams.has('sz')) {
      url.searchParams.set('sz', String(GOOGLE_AVATAR_SIZE));
      changed = true;
    }

    const sizingSuffix = /=(?:(?:s|w|h)\d+)(?:-(?:(?:s|w|h)\d+|[a-z0-9]+))*$/i;
    if (sizingSuffix.test(url.pathname)) {
      url.pathname = url.pathname.replace(sizingSuffix, (suffix) => {
        const flags = suffix
          .slice(1)
          .split('-')
          .filter((part) => !/^[swh]\d+$/i.test(part));
        return '=s' + GOOGLE_AVATAR_SIZE + (flags.length ? '-' + flags.join('-') : '');
      });
      changed = true;
    }

    if (!changed) {
      if (/\.[a-z\d]{2,8}$/i.test(url.pathname)) {
        url.searchParams.set('sz', String(GOOGLE_AVATAR_SIZE));
      } else {
        url.pathname += '=s' + GOOGLE_AVATAR_SIZE;
      }
    }

    return url.toString();
  } catch {
    return avatarUrl;
  }
}

/** Returns the stored URL as a retry source when Google sizing changed it. */
export function getAvatarImageFallbackUrl(
  avatarUrl: string | null | undefined,
  requestedUrl: string | null,
): string | null {
  return avatarUrl?.trim() && requestedUrl !== avatarUrl ? avatarUrl : null;
}
