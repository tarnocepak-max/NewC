// Kaca cair: pembiasan tepi + dispersi RGB. Panggil: const cleanup = attachLiquidGlass(element)
/**
 * @param {HTMLElement} el
 * @param {{ bezel?: number, strength?: number, radius?: number }} [options]
 */
export function attachLiquidGlass(el, { bezel = 22, strength = 46, radius } = {}) {
  if (!el || typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const chromium = /Chrome\//.test(ua);
  const id = 'lg' + Math.random().toString(36).slice(2, 8);
  const mq =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  let still = Boolean(mq?.matches);
  let svg, ro;
  const build = () => {
    const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
    if (!w || !h) return;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (!g) return;
    const img = g.createImageData(w, h);
    const hx = w / 2, hy = h / 2;
    const r =
      typeof radius === 'number' && Number.isFinite(radius)
        ? Math.max(0, Math.min(radius, hx, hy))
        : Math.min(h / 2, hx, hy);
    const ix = hx - r, iy = hy - r;
    const safeBezel = Math.max(1, bezel);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const cx = x + .5 - hx, cy = y + .5 - hy;
      const qx = Math.abs(cx) - ix, qy = Math.abs(cy) - iy;
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
      const outsideDist = Math.hypot(ox, oy);
      const insideDist = Math.min(Math.max(qx, qy), 0);
      const edgeDist = Math.max(0, r - outsideDist - insideDist);
      const k = Math.pow(Math.max(0, 1 - edgeDist / safeBezel), 2);
      let nx = 0, ny = 0;
      if (k > 0) {
        if (qx > 0 && qy > 0) {
          if (outsideDist > 0) {
            nx = Math.sign(cx) * ox / outsideDist;
            ny = Math.sign(cy) * oy / outsideDist;
          }
        } else if (qx > qy) {
          nx = Math.sign(cx);
        } else if (cy !== 0) {
          ny = Math.sign(cy);
        }
      }
      const i = (y * w + x) * 4;
      img.data[i] = 128 - nx * k * 127;
      img.data[i + 1] = 128 - ny * k * 127;
      img.data[i + 2] = 128; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const pass = (n, s, m) => `<feDisplacementMap in="SourceGraphic" in2="map" scale="${s}" xChannelSelector="R" yChannelSelector="G"/><feColorMatrix values="${m}" result="${n}"/>`;
    svg?.remove();
    document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="${c.toDataURL()}" width="${w}" height="${h}" result="map"/>${pass('r', strength * 1.18, '1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0')}${pass('g', strength, '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0')}${pass('b', strength * .82, '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0')}<feBlend in="r" in2="g" mode="screen"/><feBlend in2="b" mode="screen"/></filter></svg>`);
    svg = document.body.lastElementChild;
    el.style.backdropFilter = `url(#${id}) blur(1.5px) saturate(170%)`;
  };
  if (chromium && typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(build); ro.observe(el); }
  const onMotionChange = e => { still = Boolean(e.matches); };
  mq?.addEventListener?.('change', onMotionChange);
  const light = e => { if (!still) el.style.setProperty('--x', e.clientX - el.getBoundingClientRect().left + 'px'); };
  el.addEventListener('pointermove', light, { passive: true });
  el.addEventListener('pointerdown', light, { passive: true });
  return () => { ro?.disconnect(); svg?.remove(); el.style.backdropFilter = ''; el.style.removeProperty('--x'); mq?.removeEventListener?.('change', onMotionChange); el.removeEventListener('pointermove', light); el.removeEventListener('pointerdown', light); };
}
