import { useEffect, useRef } from 'react';

export default function SnowParticles() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let animId = 0;
    let lastTime = performance.now();
    let flakes = [];

    const createFlake = (randomY = false) => {
      const layer = Math.random(); // 0..1 depth
      const radius = layer < 0.55 ? 0.8 + Math.random() * 1.1 : layer < 0.88 ? 1.6 + Math.random() * 1.4 : 2.6 + Math.random() * 1.7;
      const speedY = 18 + layer * 46 + Math.random() * 14;
      const alpha = 0.2 + layer * 0.55;
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : -10 - Math.random() * 40,
        radius,
        speedY,
        driftAmp: 6 + layer * 16,
        driftFreq: 0.4 + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
        wind: -4 + Math.random() * 10,
        alpha,
        glow: layer > 0.82,
      };
    };

    const initFlakes = () => {
      const targetCount = Math.min(145, Math.max(60, Math.floor((width * height) / 13500)));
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
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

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

        ctx.beginPath();
        if (f.glow) {
          const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.radius * 2.2);
          grad.addColorStop(0, `rgba(255, 255, 255, ${f.alpha})`);
          grad.addColorStop(0.55, `rgba(226, 232, 240, ${f.alpha * 0.45})`);
          grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = grad;
          ctx.arc(f.x, f.y, f.radius * 2.2, 0, Math.PI * 2);
        } else {
          ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha})`;
          ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        }
        ctx.fill();
      }

      animId = window.requestAnimationFrame(tick);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        window.cancelAnimationFrame(animId);
        animId = 0;
      } else {
        lastTime = performance.now();
        if (!animId) animId = window.requestAnimationFrame(tick);
      }
    };

    resize();
    animId = window.requestAnimationFrame(tick);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 w-screen h-screen pointer-events-none"
      style={{ zIndex: 50 }}
    />
  );
}
