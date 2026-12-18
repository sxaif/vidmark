export function detectPrimaryVideo(root: ParentNode = document): HTMLVideoElement | null {
  const videos = Array.from(root.querySelectorAll('video'));
  if (videos.length === 0) {
    return null;
  }
  let best: HTMLVideoElement | null = null;
  let bestArea = -1;
  for (const video of videos) {
    const rect = video.getBoundingClientRect();
    const area = Math.max(0, rect.width) * Math.max(0, rect.height);
    if (area > bestArea) {
      best = video;
      bestArea = area;
    }
  }
  return best;
}
