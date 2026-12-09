import { useEffect, useRef } from 'react';

interface HeroAuroraProps {
  className?: string;
}

export function HeroAurora({ className = '' }: HeroAuroraProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let animationFrameId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const beams = [
      {
        baseX: 0.18,
        baseY: 0.16,
        radiusX: 0.56,
        radiusY: 0.34,
        speedX: 0.00024,
        speedY: 0.00018,
        phase: 0.5,
        tiltSpeed: 0.00014,
        tiltAmp: 0.16,
        stops: [
          [0, 'rgba(244, 244, 245, 0.22)'],
          [0.35, 'rgba(161, 161, 170, 0.11)'],
          [0.7, 'rgba(82, 82, 91, 0.04)'],
          [1, 'rgba(0, 0, 0, 0)'],
        ] as const,
      },
      {
        baseX: 0.5,
        baseY: 0.12,
        radiusX: 0.68,
        radiusY: 0.38,
        speedX: -0.0002,
        speedY: 0.00022,
        phase: 2.2,
        tiltSpeed: -0.00012,
        tiltAmp: 0.12,
        stops: [
          [0, 'rgba(255, 255, 255, 0.24)'],
          [0.38, 'rgba(212, 212, 216, 0.12)'],
          [0.72, 'rgba(113, 113, 122, 0.045)'],
          [1, 'rgba(0, 0, 0, 0)'],
        ] as const,
      },
      {
        baseX: 0.82,
        baseY: 0.18,
        radiusX: 0.58,
        radiusY: 0.34,
        speedX: 0.00022,
        speedY: -0.00019,
        phase: 4.1,
        tiltSpeed: 0.00015,
        tiltAmp: 0.15,
        stops: [
          [0, 'rgba(228, 228, 231, 0.20)'],
          [0.36, 'rgba(148, 163, 184, 0.10)'],
          [0.72, 'rgba(71, 85, 105, 0.035)'],
          [1, 'rgba(0, 0, 0, 0)'],
        ] as const,
      },
    ];

    const render = (time: number) => {
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'screen';

      for (const b of beams) {
        const offsetX = Math.sin(time * b.speedX + b.phase) * width * 0.11;
        const offsetY = Math.cos(time * b.speedY + b.phase) * height * 0.09;
        const cx = width * b.baseX + offsetX;
        const cy = height * b.baseY + offsetY;
        const rx = Math.max(width * b.radiusX, 320);
        const ry = Math.max(height * b.radiusY, 180);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(Math.sin(time * b.tiltSpeed + b.phase) * b.tiltAmp);
        ctx.scale(1, ry / rx);

        const grad = ctx.createRadialGradient(0, 0, rx * 0.03, 0, 0, rx);
        for (const [stop, color] of b.stops) {
          grad.addColorStop(stop, color);
        }

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.globalCompositeOperation = 'source-over';

      // Fade progressivo para o preto para diluir suavemente antes da base
      const fadeGrad = ctx.createLinearGradient(0, height * 0.18, 0, height);
      fadeGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      fadeGrad.addColorStop(0.65, 'rgba(0, 0, 0, 0.55)');
      fadeGrad.addColorStop(1, 'rgba(0, 0, 0, 1)');
      ctx.fillStyle = fadeGrad;
      ctx.fillRect(0, 0, width, height);

      if (!prefersReducedMotion) {
        animationFrameId = window.requestAnimationFrame(render);
      }
    };

    animationFrameId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden ${className}`}
    >
      <canvas ref={canvasRef} className="block size-full" />
    </div>
  );
}