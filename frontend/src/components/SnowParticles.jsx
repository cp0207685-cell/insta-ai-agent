import { useEffect, useRef } from 'react';

export default function SnowParticles() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    // Pre-render one glowing snow sprite offscreen to avoid per-frame gradient allocations
    const sprite = document.createElement('canvas');
    sprite.width = 24;
    sprite.height = 24;
    const sctx = sprite.getContext('2d');
    if (sctx) {
      const grad = sctx.createRadialGradient(12, 12, 0, 12, 12, 12);
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
      grad.addColorStop(0.45, 'rgba(226, 232, 240, 0.55)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 24, 24);
    }

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let animId = 0;
    let lastDraw = performance.now();
    let flakes = [];

    const createFlake = (randomY = false) => {
      const layer = Math.random();
      const radius = layer < 0.55 ? 0.9 + Math.random() * 1.1 : layer < 0.88 ? 1.6 + Math.random() * 1.3 : 2.4 + Math.random() * 1.6;
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : -10 - Math.random() * 40,
        radius,
        speedY: 18 + layer * 44 + Math.random() * 12,
        driftAmp: 6 + layer * 14,
        driftFreq: 0.4 + Math.random() * 0.8,
        phase: Math.random() * Math.PI * 2,
        wind: -4 + Math.random() * 10,
        alpha: 0.22 + layer * 0.55,
        glow: layer > 0.78,
      };
    };

    const initFlakes = () => {
      const targetCount = Math.min(115, Math.max(50, Math.floor((width * height) / 15500)));
      flakes = Array.from({ length: targetCount }, () => createFlake(true));
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initFlakes();
    };

    const tick = (now) => {
      animId = window.requestAnimationFrame(tick);
      if (document.hidden) return;

      const elapsed = now - lastDraw;
      if (elapsed < 30) return; // Smooth ~33fps cap so UI interactions remain instant
      lastDraw = now;
      const dt = Math.min(0.06, elapsed / 1000);

      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < flakes.length; i += 1) {
        const f = flakes[i];
        f.phase += f.driftFreq * dt;
        f.y += f.speedY * dt;
        f.x += (f.wind + Math.sin(f.phase) * f.driftAmp) * dt;

        if (f.y > height + 12) {
          flakes[i] = createFlake(false);
          continue;
        }
        if (f.x > width + 12) f.x = -12;
        else if (f.x < -12) f.x = width + 12;

        if (f.glow) {
          const size = f.radius * 4.4;
          ctx.globalAlpha = f.alpha;
          ctx.drawImage(sprite, f.x - size / 2, f.y - size / 2, size, size);
        } else {
          ctx.globalAlpha = f.alpha;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };

    resize();
    animId = window.requestAnimationFrame(tick);
    window.addEventListener('resize', resize);

    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 w-screen h-screen pointer-events-none"
      style={{ zIndex: 40 }}
    />
  );
}
