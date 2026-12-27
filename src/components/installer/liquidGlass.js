// Kaca cair: pembiasan tepi + dispersi RGB. Panggil: const cleanup = attachLiquidGlass(element)
export function attachLiquidGlass(el, { bezel = 22, strength = 46 } = {}) {
  const ua = navigator.userAgent, chromium = /Chrome\//.test(ua);
  const id = 'lg' + Math.random().toString(36).slice(2, 8);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let svg, ro;
  const build = () => {
    const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
    if (!w || !h) return;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), img = g.createImageData(w, h), r = h / 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = x + .5 - Math.min(Math.max(x + .5, r), w - r), dy = y + .5 - r;
      const d = Math.hypot(dx, dy), k = Math.pow(Math.max(0, 1 - Math.max(0, r - d) / bezel), 2);
      const i = (y * w + x) * 4;
      img.data[i] = 128 - (d ? dx / d : 0) * k * 127;
      img.data[i + 1] = 128 - (d ? dy / d : 0) * k * 127;
      img.data[i + 2] = 128; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const pass = (n, s, m) => `<feDisplacementMap in="SourceGraphic" in2="map" scale="${s}" xChannelSelector="R" yChannelSelector="G"/><feColorMatrix values="${m}" result="${n}"/>`;
    svg?.remove();
    document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="${c.toDataURL()}" width="${w}" height="${h}" result="map"/>${pass('r', strength * 1.18, '1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0')}${pass('g', strength, '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0')}${pass('b', strength * .82, '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0')}<feBlend in="r" in2="g" mode="screen"/><feBlend in2="b" mode="screen"/></filter></svg>`);
    svg = document.body.lastElementChild;
    el.style.backdropFilter = `url(#${id}) blur(1.5px) saturate(170%)`;
  };
  if (chromium) { ro = new ResizeObserver(build); ro.observe(el); }
  const light = e => { if (!still) el.style.setProperty('--x', e.clientX - el.getBoundingClientRect().left + 'px'); };
  el.addEventListener('pointermove', light, { passive: true });
  el.addEventListener('pointerdown', light, { passive: true });
  return () => { ro?.disconnect(); svg?.remove(); el.style.backdropFilter = ''; el.removeEventListener('pointermove', light); el.removeEventListener('pointerdown', light); };
}
