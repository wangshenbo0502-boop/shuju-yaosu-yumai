import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Steps } from '../Studio';
import type { InsightsBundle } from '../types';
import { formatNum } from '../dataLoader';

type Pair={
  id:string; label:string; measured:number|null; ref?:number|null;
  active:boolean; onPick:()=>void;
};

type Balance = '全部' | '缺口' | '富余' | '持平';

function balanceOf(row: Pair) {
  if (row.measured == null || row.ref == null) return null;
  const delta = row.measured - row.ref;
  return delta === 0 ? '持平' : delta > 0 ? '富余' : '缺口';
}

export function PairPlot({ rows, unit, label, reference, places = 2, pending = false }: {
  rows: Pair[]; unit: string; label: string; reference: string; places?: number; pending?: boolean;
}) {
  const values = rows.flatMap(r => [r.measured,r.ref]).filter((v): v is number => v != null);
  const max = Math.max(4,Math.ceil(Math.max(...values) / 4) * 4);
  const [filter, setFilter] = useState<Balance>('全部');
  const [measured, setMeasured] = useState(true);
  const [baseline, setBaseline] = useState(true);
  const [hover, setHover] = useState<string | null>(null);
  const [locked, lock] = useState<string | null>(null);
  const selectedId = rows.find(r => r.active)?.id;
  const subsets = ['全部','缺口','富余','持平'] as const;
  const currentFilter = pending || !rows.some(r => balanceOf(r) === filter) ? '全部' : filter;
  const filtered = currentFilter === '全部' ? rows : rows.filter(r => balanceOf(r) === currentFilter);
  const activePage = Math.max(0, Math.floor(filtered.findIndex(r => r.active) / 9));
  const pages = Math.ceil(filtered.length / 9);
  const selectionFilteredOut = !!selectedId && !filtered.some(row => row.active);
  useEffect(() => {
    if (selectionFilteredOut) setFilter('全部');
  }, [selectionFilteredOut]);
  const [page, setPage] = useState(activePage);
  useEffect(() => {
    setPage(activePage);
    setHover(null);
    lock(value => value === selectedId ? value : null);
  }, [activePage, selectedId, currentFilter]);
  useEffect(() => {
    setFilter('全部');
    lock(null);
  }, [pending]);
  useEffect(() => {
    const clear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setHover(null); lock(null); }
    };
    window.addEventListener('keydown',clear);
    return () => window.removeEventListener('keydown',clear);
  }, []);
  const at = Math.min(page, Math.max(0, pages - 1));
  const visible = filtered.slice(at*9, at*9+9);
  const x = (v: number) => v*100/max;
  const ticks = [0,.25,.5,.75,1].map(t => t*max);
  const tip = visible.findIndex(r => r.id === (locked ?? hover));
  const detail = (r: Pair) => {
    const delta = r.measured == null || r.ref == null ? null : r.measured - r.ref;
    return [r.label, label + ' ' + formatNum(r.measured, places) + ' ' + unit,
      ...(r.ref != null ? [reference + ' ' + formatNum(r.ref, pending ? 0 : 2) + ' ' + unit] : []),
      ...(pending || delta == null ? [] : [balanceOf(r) + (delta === 0 ? '' : ' ' + formatNum(Math.abs(delta), Math.abs(delta) < .01 ? 4 : 2) + ' ' + unit)]),
    ];
  };
  const advance = (p: number) => {
    setPage(p);
    lock(null);
    setHover(null);
  };
  return <div className="ac-pairs" role="group" aria-label={label}>
    <div className="ac-key">
      <div className="ac-factors" role="group" aria-label="对照图层">
        <button onClick={() => setMeasured(v => !v)} aria-pressed={measured} disabled={!baseline}
          title={'显示或隐藏' + label}><i className="ac-check"/>{label}</button>
        <button onClick={() => setBaseline(v => !v)} aria-pressed={baseline} disabled={!measured}
          title={'显示或隐藏' + reference}><i className="ac-diamond"/>{reference}</button>
      </div>
      {!pending && <div className="folio-step" role="group" aria-label="按供需情况筛选">
        {subsets.map(value => <button key={value}
          aria-pressed={currentFilter === value}
          disabled={value !== '全部' && !rows.some(r => balanceOf(r) === value)}
          onClick={() => {
            const matches = value === '全部' ? rows : rows.filter(r => balanceOf(r) === value);
            if (!matches.some(r => r.active)) matches[0]?.onPick();
            setFilter(value);
            advance(0);
          }}>{value}</button>)}
      </div>}
      <div className="ac-pager">
        <span className="ac-count">{filtered.length} 个辖区</span>
        <button aria-label="上一页辖区" disabled={at === 0} onClick={() => advance(at-1)}><ChevronLeft size={21}/></button>
        <span>{at + 1} / {pages}</span>
        <button aria-label="下一页辖区" disabled={at >= pages-1} onClick={() => advance(at+1)}><ChevronRight size={21}/></button>
      </div>
    </div>
    <div className="ac-pair-axis" aria-hidden><div/><div>{ticks.map(t =>
      <span key={t} style={{ left:x(t) + '%' }}>{t} {unit}</span>
    )}</div></div>
    <div className="ac-pair-scroll">
      {visible.map(r => {
        const coords = [measured ? r.measured : null, baseline ? r.ref : null]
          .filter((v): v is number => v != null).map(x);
        const start = coords.length > 1 ? Math.min(...coords) : 0;
        const end = coords.length > 0 ? Math.max(...coords) : 0;
        return <button key={r.id} aria-pressed={r.active} aria-label={detail(r).join(' · ')}
          onPointerEnter={e => { if (e.pointerType === 'mouse') setHover(r.id); }}
          onPointerLeave={() => setHover(null)}
          onFocus={() => setHover(r.id)} onBlur={() => setHover(null)}
          onClick={() => { lock(locked === r.id ? null : r.id); setHover(null); r.onPick(); }}>
          <span>{r.label}</span>
          <div className="ac-run">
            {ticks.map(t => <i key={t} style={{ left:x(t)+'%' }}/>)}
            <b style={{ left:start+'%', width:(end-start)+'%', background:measured ? 'var(--ac-aqua)' : 'var(--ac-gold)' }}/>
            {r.ref != null && <i className="ac-dot ac-ref" style={{ left:x(r.ref)+'%', opacity:Number(baseline) }}/>}
            {r.measured != null && <i className="ac-dot ac-value" style={{ left:x(r.measured)+'%', opacity:Number(measured) }}/>}
          </div>
          <strong>{measured ? formatNum(r.measured, places) : formatNum(r.ref, pending ? 0 : 2)} {unit}</strong>
        </button>;
      })}
      {tip >= 0 && <div className="ac-pair-tip" role="status"
        style={tip < 5 ? { top: (tip + 1) / 9 * 100 + '%' } : { bottom: (9-tip) / 9 * 100 + '%' }}>
        {detail(visible[tip]).map((line, i) => <span key={i}>{line}</span>)}
        <small>{locked === visible[tip].id ? '已锁定 · 再点解锁' : '点击锁定'}</small>
      </div>}
    </div>
  </div>;
}

export function Sheet({title,close,children}:{title:string;close:()=>void;children:React.ReactNode}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=ref.current!;
    el.showModal();
    const old=document.body.style.overflow;
    document.body.style.overflow='hidden';
    return ()=>{el.close();document.body.style.overflow=old;};
  },[]);
  return <dialog ref={ref} aria-label={title} className="ac-sheet"
    onCancel={close} onClick={e=>{if(e.target===ref.current)close();}}>
    <div>
      <header><h2>{title}</h2><button onClick={close} aria-label="关闭"><X size={26}/></button></header>
      <section>{children}</section>
    </div>
  </dialog>;
}

export function RailReview({insights}:{insights:InsightsBundle}){
  const rail=insights.supplementalV65.railTransit;
  const budgets=Array.from(new Set((rail?.sameBudget??[]).map(r=>r.预算百分比)));
  const [budget,setBudget]=useState(budgets[0]);
  const rows=rail?.sameBudget.filter(r=>r.预算百分比===budget);
  if(!rail||!rows?.length)return <p>未读取到轨道补充证据。</p>;
  const pairs=[
    {name:'运力缺口',unit:'万人次',values:rows.map(r=>r.缺口万人次)},
    {name:'冗余运力',unit:'万人次',values:rows.map(r=>r.冗余万人次)},
    {name:'严重缺口',unit:'线路日',values:rows.map(r=>r.严重缺口线路日)},
    {name:'加权损失',unit:'',values:rows.map(r=>r.损失4比1)},
  ];
  return <>
    <div className="folio-split">
      <b>额外运力预算</b>
      <Steps label="轨道额外运力预算" items={budgets} value={budget} change={setBudget} unit="%"/>
    </div>
    <p>同预算对照覆盖 {rows[0].天数} 天、{rows[0].线路日数} 个线路日。加权损失按缺口的 4 倍与冗余之和计算。</p>
    <div className="ac-scroll"><table>
      <thead><tr><th>分配方法</th>{pairs.map(m => <th key={m.name}>{m.name}{m.unit ? '（'+m.unit+'）' : ''}</th>)}</tr></thead>
      <tbody>{rows.map((row, i) => <tr key={row.分配方法}>
        <th>{row.分配方法}</th>
        {pairs.map(m => <td key={m.name}>{formatNum(m.values[i], m.unit==='线路日' ? 0 : 2)}</td>)}
      </tr>)}</tbody>
    </table></div>
    <p>{rail.version} · {rail.coverage}。全线客运量包含通勤，本项单列对照，不计入景区模型成绩。</p>
  </>;
}
