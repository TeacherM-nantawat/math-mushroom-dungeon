export function getDriveFileId(url) {
  if (!url) return '';
  const clean = String(url).trim().replace(/^["']|["']$/g, '');
  if (clean.includes('/folders/')) return '';
  const match = clean.match(/\/d\/([a-zA-Z0-9_-]+)/) || clean.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return match && match[1] ? match[1] : '';
}

export function normalizeDriveImageUrl(url, size = 600, preferThumbnail = false) {
  if (!url) return '';
  const clean = String(url).trim().replace(/^["']|["']$/g, '');
  if (clean.startsWith('/assets/') || clean.startsWith('/')) return clean;
  if (clean.startsWith('assets/')) return `/${clean}`;
  if (clean.includes('lh3.googleusercontent.com/d/') || clean.includes('drive.google.com/thumbnail')) {
    return clean;
  }
  const driveId = getDriveFileId(clean);
  if (!driveId) return clean;
  if (
    clean.includes('drive.google.com') ||
    clean.includes('lh3.google') ||
    clean.includes('drive.usercontent.google.com')
  ) {
    if (preferThumbnail) {
      return `https://drive.google.com/thumbnail?id=${driveId}&sz=w${size}`;
    }
    return `https://lh3.googleusercontent.com/d/${driveId}=w${size}`;
  }
  return clean;
}

export function getDriveFallbackUrl(url, size = 600) {
  const clean = String(url || '').trim();
  const driveId = getDriveFileId(clean);
  if (!driveId) return '';
  if (clean.includes('lh3.googleusercontent.com')) {
    return `https://drive.google.com/thumbnail?id=${driveId}&sz=w${size}`;
  }
  return `https://lh3.googleusercontent.com/d/${driveId}=w${size}`;
}