import { useEffect, useRef } from 'react';

type Point = [number, number, number];
export type FigureKind = 'source' | 'graph' | 'evidence';

// Draw in one isometric coordinate system so the cutaway stays sharp at every pixel density.
function drawFigure(ctx: CanvasRenderingContext2D, kind: FigureKind, open: number) {
  const project = ([x, y, z]: Point) => [160 + (x - y) * .88, 119 + (x + y) * .41 - z] as const;
  function path(points: Point[], stroke: string, fill?: string, width = 1) {
    ctx.beginPath();
    points.forEach((point, i) => {
      const [x, y] = project(point);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function plate(x: number, y: number, w: number, h: number, z: number, depth: number, color: string, edge: string) {
    const a: Point = [x, y, z], b: Point = [x + w, y, z], c: Point = [x + w, y + h, z], d: Point = [x, y + h, z];
    const lower = ([px, py, pz]: Point): Point => [px, py, pz - depth];
    path([d, c, lower(c), lower(d)], '#465156', '#121617');
    path([c, b, lower(b), lower(c)], '#394348', '#0c0e10');
    path([a, b, c, d], edge, color);
  }
  function dot(point: Point, radius: number, color: string) {
    const [x, y] = project(point);
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
  }
  const ink = '#97afa9';
  ctx.clearRect(0, 0, 320, 190);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (kind === 'source') {
    for (let i = 0; i < 5; i++) {
      const z = -9 + i * (7 + open * 2.2);
      plate(-62, -46, 124, 92, z, 3, i === 4 ? '#1c2324' : '#151a1b', i === 4 ? '#818e90' : '#525d60');
      if (i === 4) {
        // Ruled document, with two spans replaced by opaque masks.
        const lengths = [28, 88, 69, 81, 58, 82];
        lengths.forEach((len, n) => {
          const y = -29 + n * 10;
          path([[-49, y, z + .8], [-49 + len, y, z + .8]], n === 0 ? ink : '#798485', undefined, n === 0 ? 2 : 1);
          if (n === 2 || n === 4) plate(-38 + n * 3, y - 2, n === 2 ? 31 : 23, 5, z + 1.5, .3, '#9ac2b5', '#9ac2b5');
        });
      }
    }
  } else if (kind === 'graph') {
    plate(-76, -40, 152, 80, -4, 5, '#13191a', '#5a6669');
    for (const lane of [-24, 0, 24]) {
      path([[-69, lane, -3], [-44, lane, -3], [-34, lane / 2, -3], [57, lane / 2, -3], [68, lane, -3]], '#546664');
      dot([-67, lane, -2], 1.6, ink);
      dot([68, lane, -2], 1.6, ink);
    }
    for (const [i, base] of [-33, -4, 25].entries()) {
      const x = base + (i - 1) * open * 9;
      // Open rectangular frames let the graph traces show through the approval gate.
      plate(x, -33, 6, 6, 63, 65, '#3b4948', '#667777');
      plate(x, 27, 6, 6, 63, 65, '#3b4948', '#818f8c');
      plate(x, -33, 6, 66, 65, 5, '#2c3635', i === 2 ? '#a6beb4' : '#768781');
      for (let offset = 3; offset < 59; offset += 8) {
        path([[x + 6.2, -30 + offset, 64], [x + 6.2, -30 + offset, 61]], '#9baea7');
      }
    }
  } else {
    plate(-53, -53, 106, 106, -6, 4, '#121718', '#54615e');
    // Evidence anchors and a single raised finding preserve the topology of the sample graph.
    const nodes = [[-34, -28], [16, -28], [-34, 20], [16, 20]] as const;
    nodes.forEach(([x, y]) => {
      path([[0, 0, -5], [x + 8, 0, -5], [x + 8, y + 8, -5]], '#748680');
      plate(x, y, 17, 17, 1, 4, '#263332', '#889c96');
      dot([x + 8, y + 8, 2], 1.6, '#c5d9cd');
    });
    const top = 42 + open * 16;
    for (const [x, y] of [[-25, -25], [25, -25], [-25, 25], [25, 25]] as const) {
      ctx.setLineDash([2, 4]);
      path([[x, y, 2], [x, y, top - 3]], '#626f6f');
      ctx.setLineDash([]);
    }
    plate(-32, -32, 64, 64, top, 5, '#202a29', '#94a6a1');
    const ring = Array.from({ length: 49 }, (_, i): Point => {
      const angle = Math.PI * 2 * i / 48;
      return [20 * Math.cos(angle), 20 * Math.sin(angle), top + 1];
    });
    path(ring, '#728780');
    path([[-9, 2, top + 2], [-1, 9, top + 2], [10, -10, top + 2]], '#c0d5c8', undefined, 2.1);
  }
}

export function PipelineFigure({ kind, active }: { kind: FigureKind; active: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const position = useRef(0);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    let frame = 0;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const target = active ? 1 : 0;
    const start = position.current;
    const time = performance.now();
    const render = () => {
      const progress = reduced.matches ? 1 : Math.min((performance.now() - time) / 330, 1);
      position.current = start + (target - start) * (1 - (1 - progress) ** 3);
      const width = Math.round(el.clientWidth * window.devicePixelRatio);
      if (!width) return;
      const height = Math.round(width * 190 / 320);
      if (el.width !== width || el.height !== height) { el.width = width; el.height = height; }
      ctx.setTransform(width / 320, 0, 0, height / 190, 0, 0);
      drawFigure(ctx, kind, position.current);
      if (progress < 1 && start !== target) { cancelAnimationFrame(frame); frame = requestAnimationFrame(render); }
    };
    render();
    const observer = new ResizeObserver(render);
    observer.observe(el);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [kind, active]);
  return <canvas className="gw-figure-art" ref={canvas} aria-hidden="true" />;
}
