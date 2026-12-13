const COLORS = ['#7c5cff', '#ff6b9d', '#22c55e', '#f59e0b', '#06b6d4', '#c86bff'];

/** Lightweight canvas confetti. origin is {x, y} in viewport px (defaults to centre). */
export function confetti({ x, y, count = 90, spread = 1, power = 1 } = {}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas');
  const dpr = window.devicePixelRatio || 1;
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: 9999 });
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const ox = x ?? innerWidth / 2;
  const oy = y ?? innerHeight / 2;
  const parts = Array.from({ length: count }, () => {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * spread;
    const v = (6 + Math.random() * 9) * power;
    return {
      x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      r: 4 + Math.random() * 5, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      c: COLORS[Math.floor(Math.random() * COLORS.length)], shape: Math.random() < 0.5 ? 0 : 1, life: 1,
    };
  });
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(2, (now - last) / 16.7);
    last = now;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    let alive = 0;
    for (const p of parts) {
      p.vy += 0.32 * dt;
      p.vx *= 0.985;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.life -= 0.006 * dt;
      if (p.life <= 0 || p.y > innerHeight + 20) continue;
      alive++;
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.c;
      if (p.shape) ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
      else {
        ctx.beginPath();
        ctx.arc(0, 0, p.r / 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    if (alive) requestAnimationFrame(frame);
    else canvas.remove();
  }
  requestAnimationFrame(frame);
}

export function confettiFrom(el, opts) {
  const r = el?.getBoundingClientRect?.();
  if (!r) return confetti(opts);
  confetti({ x: r.left + r.width / 2, y: r.top + r.height / 2, count: 40, spread: 1.4, power: 0.7, ...opts });
}
