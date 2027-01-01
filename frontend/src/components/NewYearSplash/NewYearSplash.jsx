import { useEffect, useRef } from 'react';
import './NewYearSplash.css';

/**
 * Returns true during Jan 1–7 of every year.
 */
export const isNewYearCelebrationPeriod = (date = new Date()) =>
  date.getMonth() === 0 && date.getDate() >= 1 && date.getDate() <= 7;

const FIREWORK_PALETTES = [
  ['#fef08a', '#facc15', '#f59e0b', '#ffffff'], // Classic Gold & Champagne
  ['#fde68a', '#fbbf24', '#fb923c', '#fffbeb'], // Warm Amber Gold
  ['#a7f3d0', '#34d399', '#fde047', '#ffffff'], // Brynex Emerald & Gold
  ['#e0f2fe', '#60a5fa', '#fef08a', '#ffffff'], // Starlight Blue & Gold
];

const NewYearSplash = ({ fadeOut, onDismiss }) => {
  const canvasRef = useRef(null);
  const year = new Date().getFullYear();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    // Static golden bokeh/stars fallback for reduced-motion users
    if (prefersReducedMotion) {
      ctx.clearRect(0, 0, width, height);
      const starCount = 48;
      for (let i = 0; i < starCount; i++) {
        const x = ((i * 197.3) % 1) * width;
        const y = ((i * 83.7) % 1) * height;
        const r = 1 + (i % 3) * 0.8;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(250, 204, 21, 0.55)' : 'rgba(255, 255, 255, 0.35)';
        ctx.fill();
      }
      return () => {
        window.removeEventListener('resize', resize);
      };
    }

    const particles = [];
    const sparkles = [];

    // Ambient floating golden stardust
    for (let i = 0; i < 42; i++) {
      sparkles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.8 + 0.6,
        vy: -(Math.random() * 0.35 + 0.12),
        vx: (Math.random() - 0.5) * 0.2,
        phase: Math.random() * Math.PI * 2,
        color: Math.random() > 0.35 ? '#fde047' : '#ffffff',
      });
    }

    const spawnBurst = (cx, cy, count = 46, scale = 1) => {
      const palette = FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)];
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.18;
        const speed = (Math.random() * 3.8 + 1.4) * scale;
        particles.push({
          x: cx,
          y: cy,
          prevX: cx,
          prevY: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          gravity: 0.045,
          drag: 0.968,
          alpha: 1,
          decay: Math.random() * 0.012 + 0.011,
          size: Math.random() * 2.1 + 1.1,
          color: palette[i % palette.length],
          twinkle: Math.random() > 0.5,
        });
      }
    };

    // Choreographed bursts framing the central Brynex One logo (no rapid flashing)
    const burstSchedule = [
      { delay: 120, x: 0.22, y: 0.28, count: 44, scale: 1.0 },
      { delay: 340, x: 0.78, y: 0.26, count: 46, scale: 1.05 },
      { delay: 780, x: 0.5, y: 0.18, count: 54, scale: 1.15 },
      { delay: 1250, x: 0.16, y: 0.52, count: 38, scale: 0.92 },
      { delay: 1480, x: 0.84, y: 0.50, count: 40, scale: 0.95 },
      { delay: 1980, x: 0.30, y: 0.24, count: 44, scale: 1.0 },
      { delay: 2220, x: 0.70, y: 0.24, count: 44, scale: 1.0 },
    ];

    const timeouts = burstSchedule.map((b) =>
      window.setTimeout(() => {
        spawnBurst(width * b.x, height * b.y, b.count, b.scale);
      }, b.delay)
    );

    let rafId = 0;
    let tick = 0;

    const render = () => {
      tick += 1;
      // Soft trail clear for smooth golden firework arcs
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.fillRect(0, 0, width, height);

      ctx.globalCompositeOperation = 'lighter';

      // Draw ambient floating stardust
      for (let i = 0; i < sparkles.length; i++) {
        const s = sparkles[i];
        s.x += s.vx;
        s.y += s.vy;
        if (s.y < -10) {
          s.y = height + 10;
          s.x = Math.random() * width;
        }
        const twinkleAlpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(tick * 0.05 + s.phase));
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.globalAlpha = twinkleAlpha;
        ctx.fill();
      }

      // Update & draw firework particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.prevX = p.x;
        p.prevY = p.y;
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity;
        p.x += p.vx;
        p.y += p.vy;
        p.alpha -= p.decay;

        if (p.alpha <= 0.02) {
          particles.splice(i, 1);
          continue;
        }

        const flicker = p.twinkle ? 0.75 + 0.25 * Math.sin(tick * 0.3 + i) : 1;
        ctx.globalAlpha = Math.max(0, p.alpha * flicker);

        // Glowing trail line
        ctx.beginPath();
        ctx.moveTo(p.prevX, p.prevY);
        ctx.lineTo(p.x, p.y);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.stroke();

        // Bright head dot
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.75, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(rafId);
      timeouts.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && onDismiss) {
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onDismiss]);

  return (
    <div
      className={`brynex-splash-overlay brynex-ny-overlay ${fadeOut ? 'fade-out' : ''}`}
      onClick={onDismiss}
      role="status"
      aria-label={`Happy New Year ${year} — Loading Brynex One`}
    >
      <canvas ref={canvasRef} className="brynex-ny-canvas" aria-hidden="true" />

      <div className="brynex-ny-content">
        <div className="brynex-ny-script-block">
          <div className="brynex-ny-writing-wrap">
            <span className="brynex-ny-script-text">Happy New Year</span>
            <span className="brynex-ny-ink-nib" aria-hidden="true" />
          </div>

          <svg
            className="brynex-ny-flourish"
            viewBox="0 0 320 18"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="brynexGoldStroke" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(250,204,21,0)" />
                <stop offset="25%" stopColor="#f59e0b" />
                <stop offset="50%" stopColor="#fef08a" />
                <stop offset="75%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="rgba(250,204,21,0)" />
              </linearGradient>
            </defs>
            <path
              className="brynex-ny-flourish-path"
              d="M8 11 C75 2, 128 16, 160 9 C192 2, 245 16, 312 7"
              stroke="url(#brynexGoldStroke)"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>

          <div className="brynex-ny-year-row" aria-label={String(year)}>
            <span className="brynex-ny-year-line" aria-hidden="true" />
            <span className="brynex-ny-year-digits">
              {String(year).split('').map((digit, idx) => (
                <span
                  key={`${digit}-${idx}`}
                  className="brynex-ny-digit"
                  style={{ '--digit-idx': idx }}
                >
                  {digit}
                </span>
              ))}
            </span>
            <span className="brynex-ny-year-line" aria-hidden="true" />
          </div>
        </div>

        <div className="brynex-splash-logo-container brynex-ny-logo-wrap">
          <div className="brynex-ny-halo" aria-hidden="true" />
          <div className="brynex-neon-ring brynex-ny-ring" aria-hidden="true" />
          <img src="/logo.png" className="brynex-splash-logo brynex-ny-logo select-none" alt="Brynex One Logo" />
        </div>

        <h1 className="brynex-splash-title brynex-ny-title">BRYNEX ONE</h1>
        <span className="brynex-splash-subtitle brynex-ny-subtitle">Brynex Apparel Pvt.Ltd</span>

        <p className="brynex-ny-wish">Wishing you a brilliant &amp; successful {year}</p>

        <div className="brynex-splash-progress-track brynex-ny-progress-track">
          <div className="brynex-ny-progress-bar" />
        </div>
      </div>
    </div>
  );
};

export default NewYearSplash;
