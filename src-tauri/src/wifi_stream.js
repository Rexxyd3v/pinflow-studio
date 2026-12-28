// Installed once per multipart response, only in the requesting preview.
// One outstanding request per image. Slow decodes skip missed deadlines.
function streamCamera(path, endpoint) {
  const source = new URL(path, location.origin).href;
  for (const image of document.images) {
    if (image.src !== source) continue;
    let current = source, sequence = 0, deadline = performance.now();
    function request() {
      if (!image.isConnected || image.src !== current) {
        image.removeEventListener('load', loaded);
        image.removeEventListener('error', failed);
        return;
      }
      if (document.hidden) return setTimeout(request, 250);
      current = location.origin + endpoint + '?n=' + ++sequence;
      image.src = current;
    }
    let timer;
    function loaded() {
      clearTimeout(timer);
      const now = performance.now();
      deadline = Math.max(now - 12, deadline + 1000 / 30);
      timer = setTimeout(request, Math.max(0, deadline - now));
    }
    function failed() {
      clearTimeout(timer);
      timer = setTimeout(request, 500);
    }
    image.addEventListener('load', loaded);
    image.addEventListener('error', failed);
    if (image.complete) loaded();
  }
}
