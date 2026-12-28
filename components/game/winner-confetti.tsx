"use client";

import { useEffect, useRef } from "react";

const colors = ["#d4a017", "#f6f0e6", "#1f9a62", "#d64545", "#f3eee4", "#7eb6ff"];

type Piece = {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  color: string;
};

export function WinnerConfetti() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }

    let frame = 0;
    let running = true;
    const pieces: Piece[] = [];

    function resize() {
      if (!canvas) {
        return;
      }
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }

    function spawn(count: number, fromTop: boolean) {
      if (!canvas) {
        return;
      }
      for (let index = 0; index < count; index += 1) {
        pieces.push({
          x: Math.random() * canvas.width,
          y: fromTop ? -20 - Math.random() * canvas.height * 0.4 : canvas.height * 0.2,
          w: 6 + Math.random() * 8,
          h: 8 + Math.random() * 10,
          vx: -2.4 + Math.random() * 4.8,
          vy: fromTop ? 2 + Math.random() * 3.5 : -7 - Math.random() * 6,
          rot: Math.random() * Math.PI,
          vr: -0.2 + Math.random() * 0.4,
          color: colors[index % colors.length],
        });
      }
    }

    resize();
    spawn(90, false);
    spawn(50, true);
    window.addEventListener("resize", resize);

    const started = performance.now();

    function tick(now: number) {
      if (!running || !canvas || !context) {
        return;
      }
      context.clearRect(0, 0, canvas.width, canvas.height);
      const elapsed = now - started;
      if (elapsed < 2800 && Math.random() < 0.45) {
        spawn(2, true);
      }

      for (const piece of pieces) {
        piece.vy += 0.08;
        piece.x += piece.vx;
        piece.y += piece.vy;
        piece.rot += piece.vr;
        piece.vx *= 0.995;

        context.save();
        context.translate(piece.x, piece.y);
        context.rotate(piece.rot);
        context.fillStyle = piece.color;
        context.fillRect(-piece.w / 2, -piece.h / 2, piece.w, piece.h);
        context.restore();
      }

      if (elapsed < 9000 || pieces.some((piece) => piece.y < canvas.height + 30)) {
        frame = window.requestAnimationFrame(tick);
      } else {
        context.clearRect(0, 0, canvas.width, canvas.height);
      }
    }

    frame = window.requestAnimationFrame(tick);

    return () => {
      running = false;
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40 h-full w-full"
    />
  );
}
