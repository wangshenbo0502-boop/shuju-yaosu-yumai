import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, Rotate3D, RotateCcw } from 'lucide-react';
import { formatNum, formatPct } from '../dataLoader';
import { LIMIT_OPTIONS, TEAM_OPTIONS, comparePatrol, type PatrolScenario } from './AllocationScenarios';
import { paintSurface, surfaceField, through, type Point, type Project } from './AllocationSurface';

type MatrixProps = {
  scenarios: PatrolScenario[];
  selected: PatrolScenario;
  future: boolean;
  aggregate: boolean;
  onPick: (row: PatrolScenario) => void;
};
type Camera = { yaw: number; tilt: number; zoom: number };
const initial: Camera = { yaw: 29, tilt: 26, zoom: 1 };
const allLayers = { teams: true, minutes: true, base: true, upper: true };
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const trace = (pts: Point[]) => pts.map(([x, y]) => x.toFixed(2) + ',' + y.toFixed(2)).join(' ');
const distance = ([x, y]: Point, [u, v]: Point) => Math.hypot(x - u, y - v);
const lessMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function useProjectionTween(target: number[]) {
  const [state, set] = useState(target);
  const current = useRef(target);
  useLayoutEffect(() => {
    const from = current.current;
    if (from.every((n, i) => n === target[i])) return;
    if (lessMotion()) {
      current.current = target;
      set(target);
      return;
    }
    const start = performance.now();
    let frame = 0;
    function advance(now: number) {
      const t = clamp((now - start) / 510, 0, 1);
      const ease = t * t * (3 - 2 * t);
      current.current = t === 1 ? target : target.map((n, i) => from[i] + (n - from[i]) * ease);
      set(current.current);
      if (t < 1) frame = requestAnimationFrame(advance);
    }
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return state;
}

export function AllocationMatrix({ scenarios, selected, future, aggregate, onPick }: MatrixProps) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 760, h: 445 });
  const [camera, setCamera] = useState(initial);
  const [layers, setLayers] = useState(allLayers);
  const [hover, setHover] = useState<number | null>(null);
  const [locked, lock] = useState<number | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const moved = useRef(false);
  const zoomBy = (factor: number) => {
    setCamera(c => ({ ...c, zoom: clamp(c.zoom * factor, .74, 1.8) }));
  };
  const restore = () => {
    setCamera(initial);
    setLayers(allLayers);
    lock(null);
    setHover(null);
  };

  useEffect(() => {
    const el = frame.current!;
    const observer = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      if (width && height) setSize({ w: Math.round(width), h: Math.round(height) });
    });
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomBy(Math.exp(clamp(-e.deltaY * .0016, -.25, .25)));
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        lock(null);
        setHover(null);
      }
    };
    observer.observe(el);
    el.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', escape);
    return () => {
      observer.disconnect();
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', escape);
    };
  }, []);

  const selectedIndex = scenarios.indexOf(selected);
  useEffect(() => { lock(value => value === selectedIndex ? value : null); }, [selectedIndex]);
  const data = useMemo(() => {
    const rows = scenarios.map((row, i) => ({
      row, i, x: LIMIT_OPTIONS.indexOf(row.minutes) - 1, y: TEAM_OPTIONS.indexOf(row.teams) - 1,
      ...comparePatrol(row, future, aggregate),
    }));
    const values = rows.flatMap(r => [r.measured, r.upper, r.base]).filter((v): v is number => v != null);
    // Keep the baseline explicit and the vertical scale fixed while changing layer visibility.
    const step = future ? 10000 : 5;
    const low = Math.max(0, Math.floor((Math.min(...values) - step * .35) / step) * step);
    const high = Math.ceil((Math.max(...values) + step * .24) / step) * step;
    const levels = (name: 'measured' | 'base' | 'upper') => rows.map(r =>
      ((r[name] ?? r.measured ?? low) - low) / (high - low)
    );
    const ticks = Array.from({ length: 1 + (high - low) / step }, (_, i) => low + i * step);
    return { rows, ticks, levels: [...levels('measured'), ...levels('base'), ...levels('upper')] };
  }, [scenarios, future, aggregate]);
  const selectedPoint = data.rows[selectedIndex];
  const tx = selectedPoint.x, ty = selectedPoint.y;
  const target = useMemo(() => [
    layers.minutes ? -1 : tx, layers.minutes ? 1 : tx, layers.teams ? -1 : ty, layers.teams ? 1 : ty,
    Number(layers.base && !future), Number(layers.upper && !future), tx, ty, ...data.levels,
  ], [layers, tx, ty, future, data]);
  const display = useProjectionTween(target);
  const [x0, x1, y0, y1, showBase, showUpper, crossX, crossY] = display;
  const fieldKey = display.slice(8, 17).join(',');
  const field = useMemo(() => surfaceField(fieldKey.split(',').map(Number)), [fieldKey]);
  const { w, h } = size;
  const small = w < 560;
  const font = clamp(Math.round(Math.min(w / 55, h / 22)), small ? 13 : 16, 24);
  const { yaw, tilt, zoom } = camera;
  // Turn a remaining profile toward the reader as the other dimension collapses.
  const angle = (yaw - (2 - (y1-y0)) * 8 + (2 - (x1-x0)) * 22) * Math.PI / 180;
  const a = Math.cos(angle), b = Math.sin(angle);
  const inclination = tilt * Math.PI / 180;
  const span = 2 * (Math.abs(a) + Math.abs(b));
  const padX = font * (small ? 2.75 : 3.65);
  const padY = font * 1.84;
  const chartHeight = (h - padY * 2) * zoom;
  const width = Math.min(w - 2 * padX, (h - 2 * padY) * 2.56) * zoom;
  const floorHeight = chartHeight * (span * Math.sin(inclination)) /
    (span * Math.sin(inclination) + 1.39 * Math.cos(inclination));
  const frontX = b >= 0 ? 1 : -1, frontY = a >= 0 ? -1 : 1;
  const project: Project = (x, y, z = 0) => [
    w * .5 + (a * x + b * y) * width / span,
    h * .5 + (b * x - a * y) * floorHeight / span + (.5 - z) * (chartHeight - floorHeight),
  ];
  const leftOnX = a * b < 0;
  const corner = (z: number) => project(leftOnX ? frontX : -frontX, leftOnX ? -frontY : frontY, z);
  const { rows, ticks } = data;
  const tickZ = ticks.map((_, i) => i / (ticks.length - 1));
  useLayoutEffect(() => {
    if (canvas.current) paintSurface(canvas.current, field, project, frontX, frontY, tickZ, crossX, crossY, { x0, x1, y0, y1 });
  }, [size, camera, field, x0, x1, y0, y1, crossX, crossY, ticks]);
  const metric = future ? '入选目标量' : aggregate ? '加权关联份额' : '实测关联份额';
  const format = (v: number | null) => future ? formatNum(v, 2) + ' 人次' : formatPct(v);
  const describe = (p: typeof rows[number]) =>
    p.row.teams + ' 组 · ' + p.row.minutes + ' 分钟，' + metric + ' ' + format(p.measured) +
    (future ? '，待核验' : '，七日中位 ' + formatPct(p.base) + '，事后上限 ' + formatPct(p.upper));
  const nodes = rows.map(p => {
    const z = display[8 + p.i];
    const visible = (layers.minutes || p.x === tx) && (layers.teams || p.y === ty);
    return { ...p, z, visible, mid: project(p.x, p.y, z), floor: project(p.x, p.y) };
  });
  const pick = (i: number) => {
    if (moved.current || !nodes[i]?.visible) return;
    setHover(null);
    lock(locked === i ? null : i);
    onPick(nodes[i].row);
  };
  const nearest = (e: React.PointerEvent<SVGSVGElement> | React.MouseEvent<SVGSVGElement>) => {
    const direct = (e.target as Element).closest<SVGGElement>('[data-slot]');
    if (direct) return Number(direct.dataset.slot);
    const rect = e.currentTarget.getBoundingClientRect();
    const local: Point = [e.clientX - rect.left, e.clientY - rect.top];
    let index: number | null = null;
    let best = Math.min(width * .133, chartHeight * .32);
    for (const p of nodes) {
      if (!p.visible) continue;
      const d = distance(p.mid, local);
      if (d < best) { best = d; index = p.i; }
    }
    return index;
  };
  const start = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const seen = pointers.current;
    if (seen.size === 0) moved.current = false;
    seen.set(e.pointerId, [e.clientX, e.clientY]);
    if (seen.size > 1) moved.current = true;
  };
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const seen = pointers.current;
    const from = seen.get(e.pointerId);
    if (!from) {
      if (e.pointerType === 'mouse') setHover(nearest(e));
      return;
    }
    const to: Point = [e.clientX, e.clientY];
    if (!moved.current && distance(to, from) < 4) return;
    moved.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    seen.set(e.pointerId, to);
    setHover(null);
    const other = Array.from(seen).find(([key]) => key !== e.pointerId);
    if (other) {
      zoomBy(distance(to, other[1]) / Math.max(1, distance(from, other[1])));
    } else {
      setCamera(c => ({
        ...c,
        yaw: (c.yaw + (to[0] - from[0]) * .45) % 360,
        tilt: clamp(c.tilt + (to[1] - from[1]) * .25, 19, 67),
      }));
    }
  };
  const keyDown = (e: React.KeyboardEvent) => {
    const { key } = e;
    if (key.startsWith('Arrow')) {
      setCamera(c => ({
        ...c,
        yaw: c.yaw + (key === 'ArrowLeft' ? -8 : key === 'ArrowRight' ? 8 : 0),
        tilt: clamp(c.tilt + (key === 'ArrowUp' ? 5 : key === 'ArrowDown' ? -5 : 0), 19, 67),
      }));
    } else if (key === '+' || key === '=') zoomBy(1.15);
    else if (key === '-') zoomBy(1 / 1.15);
    else if (key === 'Home') restore();
    else return;
    e.preventDefault();
  };
  const toggle = (name: keyof typeof allLayers) => {
    setLayers(old => ({ ...old, [name]: !old[name] }));
    setHover(null);
  };
  const labels: Point[] = [];
  const peek = locked ?? hover;
  const tip = peek == null ? undefined : nodes[peek];
  const hasTip = tip?.visible;
  const byValue = nodes.filter(p => p.visible && p.measured != null)
    .sort((a, b) => a.measured! - b.measured!);
  const mainLabels = new Set([selectedIndex, byValue[0]?.i, byValue.at(-1)?.i]);
  const priority = (i: number) => i === peek ? 2 : i === selectedIndex ? 1 : 0;
  const guide = (layer: 'base' | 'upper') => {
    const upper = layer === 'upper';
    const opacity = upper ? showUpper : showBase;
    if (opacity === 0) return null;
    const start = upper ? 26 : 17;
    const color = upper ? '#ffd281' : '#c4ebff';
    const across = layers.minutes;
    const along: number[] = !across ? [tx] : layers.teams ? [-1,0,1] : [ty];
    const primary = (p: number, k: number) => across ? (k + 1) * 3 + p : (k + 1) + p * 3;
    return <g className={'ac-track ac-' + layer} opacity={opacity} pointerEvents="none">
      {along.map(k => {
        const [n0,n1,n2] = [0,1,2].map(n => display[start + primary(n,k)]);
        const points = Array.from({ length: 61 }, (_, i) => {
          const p = i / 30 - 1;
          return project(across ? p : k, across ? k : p, through(n0,n1,n2,p));
        });
        return <g key={k} fill="none" strokeLinecap="round">
          <polyline points={trace(points)} stroke="#0b283c84" strokeWidth={upper ? 2.85 : 3.6}/>
          <polyline points={trace(points)} stroke={color} strokeWidth={upper ? 1.55 : 2.1}
            strokeDasharray={upper ? '9 6' : '1 5'}/>
        </g>;
      })}
      {nodes.filter(p => p.visible).map(p => {
        const [x,y] = project(p.x, p.y, display[start+p.i]);
        const r = upper ? font * .32 : font * .51;
        return upper
          ? <rect key={p.i} x={-r} y={-r} width={r*2} height={r*2}
              transform={'translate(' + x + ' ' + y + ') rotate(45)'} fill="#493c26" stroke={color} strokeWidth={2.2}/>
          : <circle key={p.i} cx={x} cy={y} r={r} fill="#1637458a" stroke={color} strokeWidth={1.65}/>;
      })}
    </g>;
  };
  return <div className="ac-matrix">
    <div className="ac-matrix-head">
      <div className="ac-matrix-legend">
        <span title="仅九个节点对应实际方案，节点间曲面为平滑插值。"><i className="ac-gradient"/>{metric}{future ? '（人次）' : '（%）'}</span>
        <div className="ac-factors" role="group" aria-label="比较因素">
          {(['teams','minutes'] as const).map(key => {
            const team = key === 'teams';
            const enabled = layers[key];
            const label = team ? '巡查组数' : '双向上限';
            const held = team ? selected.teams + ' 组' : selected.minutes + ' 分钟';
            const only = !layers[team ? 'minutes' : 'teams'];
            return <button key={key} aria-pressed={enabled} aria-label={label} disabled={only}
              title={only ? '保留一个比较因素' : enabled ? '点击固定为 ' + held : '恢复比较全部' + label}
              onClick={() => toggle(key)}>
              <i className="ac-check"/>{enabled ? (small ? team ? '组数' : '时限' : label) : (small ? held : '固定 ' + held)}
            </button>;
          })}
        </div>
        {!future && <div className="ac-factors" role="group" aria-label="对照图层">
          <button aria-label="七日中位" aria-pressed={layers.base} title="显示或隐藏七日中位" onClick={() => toggle('base')}><i className="ac-ring"/>{small ? '中位' : '七日中位'}</button>
          <button aria-label="事后上限" aria-pressed={layers.upper} title="显示或隐藏事后上限" onClick={() => toggle('upper')}><i className="ac-diamond"/>{small ? '上限' : '事后上限'}</button>
        </div>}
      </div>
      <div className="ac-camera">
        <span>点选锁定 · 拖动旋转</span>
        <button aria-label="旋转矩阵" title="旋转视角" onClick={() => setCamera(c => ({ ...c, yaw: c.yaw + 25 }))}><Rotate3D/></button>
        <button aria-label="缩小矩阵" disabled={zoom <= .74} onClick={() => zoomBy(1 / 1.14)}><Minus/></button>
        <button aria-label="放大矩阵" disabled={zoom >= 1.8} onClick={() => zoomBy(1.14)}><Plus/></button>
        <button aria-label="还原视角" title="还原视角与图层" onClick={restore}><RotateCcw/></button>
      </div>
    </div>
    <div className="ac-matrix-frame" ref={frame}>
      <canvas ref={canvas} aria-hidden="true"/>
      <svg viewBox={'0 0 ' + w + ' ' + h} role="group" tabIndex={0}
        aria-label="九档巡查曲面。节点间为平滑插值，仅可点选真实档位。拖动或方向键旋转，滚轮、双指或加减键缩放，点选锁定，按 Esc 解除。"
        fontSize={font} onPointerDown={start} onPointerMove={move} onKeyDown={keyDown}
        onPointerUp={e => pointers.current.delete(e.pointerId)}
        onPointerCancel={e => pointers.current.delete(e.pointerId)}
        onPointerLeave={e => { pointers.current.delete(e.pointerId); setHover(null); }}
        onClick={e => {
          if (moved.current) return;
          const i = nearest(e);
          if (i == null) lock(null);
          else pick(i);
        }}>
        <g className="ac-floor-labels" pointerEvents="none">
          {ticks.map((t,i) => {
            const [x,y] = corner(tickZ[i]);
            return <text key={t} x={x - font * .96} y={y} dy=".33em" textAnchor="end" fill="#c9e5de">
              {future ? t / 10000 + '万' : t}
            </text>;
          })}
          <g textAnchor="middle">
            {LIMIT_OPTIONS.map((n, i) => {
              if (!layers.minutes && n !== selected.minutes) return null;
              const [x, y] = project(i - 1, frontY);
              return <text key={n} x={x + frontY * b * font * 2.25} y={y + font * (Math.abs(a) + .65)}
                fill={n === selected.minutes ? '#f8d89a' : '#d9eee9'}>{n} 分</text>;
            })}
            {TEAM_OPTIONS.map((n, i) => {
              if (!layers.teams && n !== selected.teams) return null;
              const [x, y] = project(frontX, i - 1);
              return <text key={n} x={x + frontX * a * font * 2.23} y={y + font * (Math.abs(b) + .53)}
                fill={n === selected.teams ? '#f8d89a' : '#d9eee9'}>{n} 组</text>;
            })}
          </g>
        </g>
        {guide('base')}
        {guide('upper')}
        {nodes.filter(p => p.visible).map(p => {
          const active = p.i === selectedIndex, focus = active || p.i === peek;
          const [x, y] = p.mid;
          const r = font * (focus ? .42 : .276);
          return <g key={p.i} data-slot={p.i} className="ac-column" role="button" tabIndex={0}
            aria-pressed={active} aria-label={describe(p)}
            onFocus={() => setHover(p.i)} onBlur={() => setHover(null)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); moved.current = false; pick(p.i); }
            }}>
            {focus && <g pointerEvents="none">
              <line x1={x} y1={y} x2={p.floor[0]} y2={p.floor[1]} stroke="#fff2b9" strokeWidth="1.6" strokeDasharray="4 4"/>
              <ellipse cx={p.floor[0]} cy={p.floor[1]} rx={r} ry={r * .58} stroke="#fff2b9" strokeWidth="2" fill="#152d36"/>
              <circle cx={x} cy={y} r={r*1.8} fill="#fff2b947" stroke="#ffeba4" strokeWidth="1.5"/>
            </g>}
            <circle cx={x} cy={y} r={Math.max(18,font*1.13)} fill="transparent"/>
            <circle className="ac-cap" cx={x} cy={y} r={r} fill={focus ? '#ffca68' : '#f4fffa'} stroke="#0a3548" strokeWidth="1.7"/>
          </g>;
        })}
        <g className="ac-column-values" textAnchor="middle" pointerEvents="none">
          {[...nodes].sort((p, q) => priority(q.i) - priority(p.i)).map(p => {
            if (!p.visible || !mainLabels.has(p.i)) return null;
            const peak = Math.max(p.z, showBase > .5 ? display[17+p.i] : 0, showUpper > .5 ? display[26+p.i] : 0);
            const label: Point = [
              Math.min(w - font * (future ? 2.2 : 1.55), Math.max(p.mid[0], corner(0)[0] + font * (future ? 1.78 : 1.05))),
              project(p.x, p.y, peak)[1] - font * .95,
            ];
            if (labels.some(q => Math.abs(label[0]-q[0]) < font * (future ? 4.3 : 3.2) && Math.abs(label[1]-q[1]) < font * 1.45)) return null;
            labels.push(label);
            return <text key={p.i} x={label[0]} y={label[1]}
              fill={priority(p.i) ? '#ffe2a2' : '#f5fffb'}>{formatNum(p.measured, future ? 0 : 2)}</text>;
          })}
        </g>
      </svg>
      {hasTip && <div className="ac-matrix-peek" role="status" style={{
        left: small ? '50%' : clamp(tip.mid[0], 150, w - 150),
        ...(tip.mid[1] > h * .53 ? { bottom: h - tip.mid[1] + 48 } : { top: tip.mid[1] + 22 }),
      }}>
        <b>{tip.row.teams} 组 · 双向 {tip.row.minutes} 分钟</b>
        <span>{metric} <strong>{format(tip.measured)}</strong></span>
        {!future && layers.base && <span>七日中位 <strong>{formatPct(tip.base)}</strong></span>}
        {!future && layers.upper && <span>事后上限 <strong>{formatPct(tip.upper)}</strong></span>}
        <small>{future ? '待实绩核验 · ' : ''}{locked === tip.i ? '已锁定 · 再次点击解锁' : '点击锁定方案'}</small>
      </div>}
    </div>
  </div>;
}
