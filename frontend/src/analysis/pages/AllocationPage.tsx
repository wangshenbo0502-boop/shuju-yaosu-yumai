import React, { useEffect, useMemo, useState } from 'react';
import { Heading, Pick, Steps, Next } from '../Studio';
import { ArrowRight, ChevronRight, RotateCcw, ArrowLeftRight } from 'lucide-react';
import { PairPlot, RailReview, Sheet } from './AllocationComparisons';
import { mobileGuidance, patrolGuidance, receipt, resolveForecast, type ForecastSelection } from './AllocationGuidance';
import { AllocationMatrix } from './AllocationMatrix';
import {
  TEAM_OPTIONS, LIMIT_OPTIONS, BUDGET_OPTIONS, budgetOptions, comparePatrol,
  getPatrolScenarios, pairTravel, patrolSummary, teamSummary,
  type TeamCount, type TravelLimit, type Budget,
} from './AllocationScenarios';
import './allocation.css';
import type {
  AllocationBundle,
  GeoBundle,
  InsightsBundle,
  MobileTierDistrictDetail,
  NavTargetKey,
  PatrolTierMovement,
  SiteProfile,
} from '../types';
import { formatNum, formatPct, formatSignedNum } from '../dataLoader';
import {
  ChongqingSpatialMap, TEAM_COLORS,
  type PatrolRouteOverlay,
} from '../components/ChongqingSpatialMap';

interface AllocationPageProps {
  geo: GeoBundle;
  insights: InsightsBundle;
  allocation: AllocationBundle;
  initialSiteId?: string;
  initialForecast?: ForecastSelection;
  onNavigate: (page: NavTargetKey, siteId?: string, forecast?: ForecastSelection) => void;
}

type PrimaryScene = 'patrol' | 'mobile';
type PatrolChartScope = 'single_day' | 'stage_agg';
type ModalKind = 'details' | 'checklist' | 'rail_v65' | null;

const TARGET_DATES = [
  '2026-12-13',
  '2026-12-14',
  '2026-12-15',
  '2026-12-16',
  '2026-12-17',
  '2026-12-18',
  '2026-12-19',
];

const PATROL_METHODS = [
  { key: '降幅保护', label: '降幅保护' },
  { key: '近七日中位', label: '近七日中位' },
  { key: '最近已知', label: '最近已知' },
  { key: '上周同日或中位', label: '上周同日或中位' },
  { key: '事后上限', label: '事后上限' },
];

const MOBILE_METHODS = [
  { key: '降幅保护', label: '降幅保护' },
  { key: '近七日中位', label: '近七日中位' },
  { key: '最近已知', label: '最近已知' },
  { key: '上周同日或中位', label: '上周同日或中位' },
  { key: '均分', label: '等额均分' },
  { key: '事后最小错配', label: '事后最小错配' },
];

function DispatchReading({ metric, baseline, current, name, reverse = false }: {
  metric: string;
  baseline: number | null;
  current: number | null;
  name: string;
  reverse?: boolean;
}) {
  const delta = current == null || baseline == null ? null : current - baseline;
  const trend = delta == null || Math.abs(delta) < .005 ? 'even' :
    ((delta < 0) === reverse ? 'gain' : 'loss');
  return <div className="ac-reading" aria-live="polite">
    <span>{metric}</span>
    <span className="ac-base-text">{name} <b>{formatPct(baseline)}</b></span>
    <ArrowRight aria-label="对比当前策略" size={21}/>
    <strong>{formatPct(current)}</strong>
    {delta != null && <span className={'ac-change is-' + trend}>
      {trend === 'even' ? '持平' : formatSignedNum(delta, 2) + ' 个百分点'}
    </span>}
  </div>;
}

export const AllocationPage: React.FC<AllocationPageProps> = ({
  geo,
  insights,
  allocation,
  initialSiteId,
  initialForecast,
  onNavigate,
}) => {
  const incoming = useMemo(() => initialForecast ? resolveForecast(allocation, initialForecast) : null,
    [allocation, initialForecast?.siteId, initialForecast?.date, initialForecast?.model]);
  const [scene, setScene] = useState<PrimaryScene>('patrol');
  const [notice, setNotice] = useState('');

  const [focusedSiteId, setFocusedSiteId] = useState<string>(incoming?.siteId || initialSiteId || 'CQ01');
  const [selectedDistrict, setSelectedDistrict] = useState<string>('渝中区');

  const [teams, setTeams] = useState<TeamCount>(incoming?.teams ?? 4);
  const [minutes, setMinutes] = useState<TravelLimit>(incoming?.minutes ?? 30);
  const [patrolDate, setPatrolDate] = useState<string>(incoming?.date ?? '2026-12-18');
  const [patrolMethod, setPatrolMethod] = useState<string>(incoming?.model ?? '降幅保护');
  const [patrolChartScope, setPatrolChartScope] = useState<PatrolChartScope>('single_day');

  const [budgetUnits, setBudgetUnits] = useState<Budget>(100);
  const [mobileDate, setMobileDate] = useState<string>(incoming?.date ?? '2026-12-18');
  const [mobileMethod, setMobileMethod] = useState<string>(incoming?.model ?? '降幅保护');
  const [mobileMapLayer, setMobileMapLayer] = useState<'diff' | 'assigned'>('assigned');

  const [activeModal, setActiveModal] = useState<ModalKind>(null);

  useEffect(() => {
    if (initialSiteId && insights.sites.some((s) => s.siteId === initialSiteId)) {
      setFocusedSiteId(initialSiteId);
      const found = insights.sites.find((s) => s.siteId === initialSiteId);
      if (found) {
        setSelectedDistrict(found.district);
      }
    }
  }, [initialSiteId, insights.sites]);

  useEffect(() => {
    if (!incoming || !initialForecast) return;
    const focus = insights.sites.find(s => s.siteId === incoming.siteId);
    if (focus) {
      setFocusedSiteId(focus.siteId);
      setSelectedDistrict(focus.district);
    }
    setScene('patrol');
    setPatrolDate(incoming.date);
    setMobileDate(incoming.date);
    setPatrolMethod(incoming.model);
    setMobileMethod(incoming.model);
    setTeams(incoming.teams);
    setMinutes(incoming.minutes);
    setBudgetUnits(100);
    setNotice(receipt(initialForecast, incoming, allocation.patrol, focus?.name ?? incoming.siteId));
  }, [incoming, insights.sites, allocation.patrol]);

  const focusedSite: SiteProfile = useMemo(
    () => insights.sites.find((s) => s.siteId === focusedSiteId) ?? insights.sites[0],
    [insights.sites, focusedSiteId]
  );

  const handleSelectSite = (nextSiteId: string) => {
    setNotice('');
    onNavigate('allocation', nextSiteId);
    setFocusedSiteId(nextSiteId);
    const hit = insights.sites.find((s) => s.siteId === nextSiteId);
    if (hit) {
      setSelectedDistrict(hit.district);
    }
  };

  const isSealedPatrolTier = teams === 4 && minutes === 30;
  const isSealedMobileTier = budgetUnits === 100;
  const isPatrolFuture = patrolDate === '2026-12-19';
  const isMobileFuture = mobileDate === '2026-12-19';

  const effectivePatrolMethod =
    isPatrolFuture && patrolMethod === '事后上限' ? '降幅保护' : patrolMethod;
  const effectiveMobileMethod =
    isMobileFuture && mobileMethod === '事后最小错配' ? '降幅保护' : mobileMethod;

  const [compare, setCompare] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const scenarios = useMemo(
    () => getPatrolScenarios(allocation.patrol, patrolDate, effectivePatrolMethod),
    [allocation.patrol, patrolDate, effectivePatrolMethod]
  );
  const scenario = scenarios.find(r => r.teams === teams && r.minutes === minutes)!;
  const activePatrolRow = scenario.day;
  const aggregate = compare && patrolChartScope === 'stage_agg' && !isPatrolFuture;
  const result = comparePatrol(scenario, isPatrolFuture, aggregate);
  const budgets = useMemo(
    () => budgetOptions(allocation.mobileResources, mobileDate, effectiveMobileMethod),
    [allocation.mobileResources, mobileDate, effectiveMobileMethod]
  );

  useEffect(() => {
    const receive = (event: Event) => {
      const request = (event as CustomEvent<{ teams?: number; minutes?: number }>).detail;
      const count = TEAM_OPTIONS.find(t => t === request?.teams);
      const limit = LIMIT_OPTIONS.find(m => m === request?.minutes);
      if (count || limit) setNotice('');
      if (count) setTeams(count);
      if (limit) setMinutes(limit);
      setScene('patrol');
      setActiveModal(null);
      setPatrolChartScope('single_day');
      setCompare(false);
    };
    window.addEventListener('yumai:dispatch', receive);
    return () => window.removeEventListener('yumai:dispatch', receive);
  }, []);

  const activeTeamMovements = useMemo<PatrolTierMovement[]>(() => {
    const allMoves = allocation.patrol.allTierMovements ?? [];
    if (allMoves.length > 0) {
      return allMoves
        .filter(
          (m) =>
            m.targetDate === patrolDate &&
            m.teams === teams &&
            m.minutes === minutes &&
            m.method === effectivePatrolMethod
        )
        .sort((a, b) => a.groupNo - b.groupNo);
    }
    // Fallback to sealed 4x30 table if needed
    if (isSealedPatrolTier) {
      return allocation.patrol.fourGroupDetails
        .filter((r) => r.目标日 === patrolDate && r.方法 === effectivePatrolMethod)
        .sort((a, b) => a.组号 - b.组号)
        .map((r) => ({
          targetDate: r.目标日,
          phase: r.阶段,
          teams: 4,
          minutes: 30,
          method: r.方法,
          groupNo: r.组号,
          siteCombo: r.点位组合,
          siteIds: r.点位组合.split('+'),
          siteNames: r.巡查点,
          stopCount: r.单组点数,
          weight: r.来源权重,
          actualVisits: r.关联实测人次,
          verifyHint: r.核对提示,
          provenance: 'sealed',
        }));
    }
    return [];
  }, [
    allocation.patrol.allTierMovements,
    allocation.patrol.fourGroupDetails,
    patrolDate,
    teams,
    minutes,
    effectivePatrolMethod,
    isSealedPatrolTier,
  ]);
  const patrolSensitivityNote = useMemo(() => {
    const allMoves = allocation.patrol.allTierMovements ?? [];
    if (allMoves.length === 0) return '';
    const comboSignature = (mLimit: 20 | 30 | 40) =>
      allMoves
        .filter(
          (m) =>
            m.targetDate === patrolDate &&
            m.teams === teams &&
            m.minutes === mLimit &&
            m.method === effectivePatrolMethod
        )
        .map((m) => m.siteCombo)
        .sort()
        .join(' | ');

    const sig20 = comboSignature(20);
    const sig30 = comboSignature(30);
    const sig40 = comboSignature(40);

    if(!sig20||!sig30||!sig40)return '';
    if (minutes===20)return sig20===sig30?'放宽到 30 分钟后编组不变。':'放宽到 30 分钟后编组发生变化。';
    if (minutes===40)return sig40===sig30?'与 30 分钟档的编组相同。':'与 30 分钟档的编组不同。';
    return '与 20 分钟档的编组'+(sig30===sig20?'相同':'不同')+'，与 40 分钟档'+(sig30===sig40?'相同。':'不同。');
  }, [
    allocation.patrol.allTierMovements,
    allocation.patrol.mutualPairs,
    patrolDate,
    teams,
    minutes,
    effectivePatrolMethod,
  ]);

  const patrolOverlay = useMemo<PatrolRouteOverlay>(() => {
    const nodeVals: PatrolRouteOverlay['nodeValues'] = {};
    allocation.patrol.nodeDailyValues
      .filter((r) => r.目标日 === patrolDate)
      .forEach((r) => {
        const w =
          effectivePatrolMethod === '事后上限'
            ? r.实测 ?? 0
            : effectivePatrolMethod === '近七日中位'
            ? r.近七日中位
            : effectivePatrolMethod === '最近已知'
            ? r.最近已知
            : effectivePatrolMethod === '上周同日或中位'
            ? r.上周同日或中位
            : r.降幅保护;
        nodeVals[r.序列] = {
          weight: w,
          actual: r.实测,
          closed: r.常规闭馆提示 === 1,
          manualCheck: r.需人工核对 === 1,
        };
      });

    return {
      thresholdMin: minutes,
      showTeamRoutes: activeTeamMovements.length > 0,
      nodeValues: nodeVals,
      mutualPairs: allocation.patrol.mutualPairs,
      teams: activeTeamMovements.map((m) => ({
        groupNo: m.groupNo,
        siteIds: m.siteIds,
        label: m.siteNames,
        weight: m.weight,
        actual: m.actualVisits,
      })),
    };
  }, [
    allocation.patrol.nodeDailyValues,
    allocation.patrol.mutualPairs,
    patrolDate,
    minutes,
    effectivePatrolMethod,
    activeTeamMovements,
  ]);
  const activeBudgetRows = useMemo(
    () =>
      allocation.mobileResources.budgetSummary.filter(
        (r) => r.目标日 === mobileDate && r.总份数 === budgetUnits
      ),
    [allocation.mobileResources.budgetSummary, mobileDate, budgetUnits]
  );

  const activeMobileSummary = useMemo(
    () =>
      activeBudgetRows.find((r) => r.方法 === effectiveMobileMethod) ?? null,
    [activeBudgetRows, effectiveMobileMethod]
  );

  const equalSplitSummary = useMemo(
    () => activeBudgetRows.find((r) => r.方法 === '均分') ?? null,
    [activeBudgetRows]
  );

  const activeDistrictRows = useMemo<MobileTierDistrictDetail[]>(() => {
    const allDetails = allocation.mobileResources.allTierDistrictDetails ?? [];
    if (allDetails.length > 0) {
      return allDetails
        .filter(
          (r) =>
            r.targetDate === mobileDate &&
            r.units === budgetUnits &&
            r.method === effectiveMobileMethod
        )
        .sort((a, b) => b.assigned - a.assigned || (b.ideal ?? 0) - (a.ideal ?? 0));
    }
    if (budgetUnits === 100) {
      return allocation.mobileResources.hundredUnitDetails
        .filter((r) => r.目标日 === mobileDate && r.方法 === effectiveMobileMethod)
        .sort((a, b) => b.分配份数 - a.分配份数)
        .map((r) => ({
          targetDate: r.目标日,
          phase: r.阶段,
          units: 100,
          district: r.区县,
          method: r.方法,
          assigned: r.分配份数,
          ideal: r.事后理想份数,
          shortage: r.缺口份数,
          surplus: r.富余份数,
          provenance: 'sealed',
        }));
    }
    return [];
  }, [
    allocation.mobileResources.allTierDistrictDetails,
    allocation.mobileResources.hundredUnitDetails,
    mobileDate,
    budgetUnits,
    effectiveMobileMethod,
  ]);

  const medianDistrictMap = useMemo(() => {
    const map: Record<string, number> = {};
    (allocation.mobileResources.allTierDistrictDetails ?? [])
      .filter(
        (r) =>
          r.targetDate === mobileDate &&
          r.units === budgetUnits &&
          r.method === '近七日中位'
      )
      .forEach((r) => {
        map[r.district] = r.assigned;
      });
    return map;
  }, [allocation.mobileResources.allTierDistrictDetails, mobileDate, budgetUnits]);

  const activeDistrictDetail = useMemo(
    () =>
      activeDistrictRows.find((r) => r.district === selectedDistrict) ?? null,
    [activeDistrictRows, selectedDistrict]
  );

  const mobileDistrictMapValues = useMemo(() => {
    const map: Record<string, number> = {};
    activeDistrictRows.forEach((r) => {
      if (mobileMapLayer === 'assigned' || isMobileFuture) {
        map[r.district] = r.assigned;
      } else {
        const diff = (r.surplus ?? 0) - (r.shortage ?? 0);
        map[r.district] = diff;
      }
    });
    return map;
  }, [activeDistrictRows, mobileMapLayer, isMobileFuture]);
  const siteLinkageStatus = useMemo(() => {
    const in16 = allocation.patrol.nodes.some((n) => n.siteId === focusedSite.siteId);
    const excluded = allocation.patrol.excludedNodes.find(
      (n) => n.siteId === focusedSite.siteId
    );
    const matchedGroup = activeTeamMovements.find((m) =>
      m.siteIds.includes(focusedSite.siteId)
    );
    const hostMobile = activeDistrictRows.find((d) => d.district === focusedSite.district);

    return {
      in16,
      excluded,
      matchedGroup,
      hostMobile,
    };
  }, [
    allocation.patrol.nodes,
    allocation.patrol.excludedNodes,
    activeTeamMovements,
    activeDistrictRows,
    focusedSite,
  ]);

  const plan = useMemo(() => patrolGuidance(
    allocation.patrol, activeTeamMovements, patrolDate, effectivePatrolMethod, minutes, focusedSite.siteId,
  ), [allocation.patrol, activeTeamMovements, patrolDate, effectivePatrolMethod, minutes, focusedSite.siteId]);
  const districtAdvice = mobileGuidance(selectedDistrict, activeDistrictDetail?.assigned, effectiveMobileMethod);
  const isPatrol = scene === 'patrol';
  const date = isPatrol ? patrolDate : mobileDate;
  const isFuture = isPatrol ? isPatrolFuture : isMobileFuture;
  const sealed = isPatrol ? isSealedPatrolTier : isSealedMobileTier;
  const strategies = isPatrol ? PATROL_METHODS : MOBILE_METHODS;
  const activeStrategy = isPatrol ? effectivePatrolMethod : effectiveMobileMethod;
  const chooseDate = (next: string) => {
    if (isPatrol) {
      setPatrolDate(next);
      setPatrolChartScope('single_day');
      if (next === '2026-12-19' && patrolMethod === '事后上限') setPatrolMethod('降幅保护');
    } else {
      setMobileDate(next);
      if (next === '2026-12-19' && mobileMethod === '事后最小错配') setMobileMethod('降幅保护');
    }
  };
  const restore = () => {
    setNotice('');
    chooseDate('2026-12-18');
    if (isPatrol) {
      setTeams(4);
      setMinutes(30);
      setPatrolMethod('降幅保护');
    } else {
      setBudgetUnits(100);
      setMobileMethod('降幅保护');
      setMobileMapLayer('assigned');
    }
    setResetKey(k => k + 1);
    if (isPatrol) handleSelectSite('CQ01');
    else setSelectedDistrict('渝中区');
  };
  const sourceNote=sealed?'定稿封存':'同算法复算';
  const nPairs=allocation.patrol.mutualPairs.filter(p=>minutes===20?p.ok20:minutes===30?p.ok30:p.ok40).length;
  const shortName = (id: string) => insights.sites.find(s => s.siteId === id)?.name
    .replace(/^重庆(?=磁器口|人民大礼堂|科技馆|湖广会馆)/, '').replace('民俗风貌区', '').replace('中国三峡', '三峡') ?? id;
  const selectedNode=patrolOverlay.nodeValues[focusedSite.siteId];
  const focusStatus=siteLinkageStatus.matchedGroup?'第 '+siteLinkageStatus.matchedGroup.groupNo+' 组'
    :!siteLinkageStatus.in16?(siteLinkageStatus.excluded?'代表点范围有差异':'无核验坐标')
    :selectedNode?.closed?'常规闭馆 · 需核验':'本档未编组';
  const dateName=(d:string)=>d.slice(5).replace('-','/')+' · '+(d==='2026-12-19'?'待核':d==='2026-12-18'?'留出':'回放');
  const selectedDistrictRows=activeDistrictRows.map(d=>({
    id:d.district,label:d.district,measured:d.assigned,ref:isMobileFuture?medianDistrictMap[d.district]:d.ideal,
    active:d.district===selectedDistrict,onPick:()=>setSelectedDistrict(d.district),
  }));
  const chooseDistrict=(d:string)=>{if(d)setSelectedDistrict(d);};
  const districtAlternatives = activeBudgetRows.map(summary =>
    allocation.mobileResources.allTierDistrictDetails?.find(d =>
      d.targetDate === mobileDate && d.units === budgetUnits &&
      d.method === summary.方法 && d.district === selectedDistrict
    )
  ).filter((r): r is MobileTierDistrictDetail => Boolean(r));
  const isMapDiff=mobileMapLayer==='diff'&&!isMobileFuture;
  const unitBalance=(d:MobileTierDistrictDetail)=>{
    if(d.shortage==null||d.surplus==null)return '待实绩';
    const quantity = (v:number) => formatNum(v, v < .01 ? 4 : 2) + ' 份';
    return d.shortage>0?'缺口 '+quantity(d.shortage):d.surplus>0?'富余 '+quantity(d.surplus):'持平';
  };

  // The assistant receives the same recorded rows as the map, the matrix and the drawer.
  useEffect(() => {
    const common = {
      场景: isPatrol ? '景区巡查' : '跨区调配',
      日期: date,
      阶段: isPatrol ? activePatrolRow?.阶段 : activeMobileSummary?.阶段,
      策略: activeStrategy,
      来源: sourceNote,
      视图: compare ? (isPatrol ? '九档矩阵' : '辖区对比') : '地图',
    };
    const detail = isPatrol ? {
      ...common, 组数: teams, 双向分钟上限: minutes,
      焦点景区: focusedSite.name, 入组选点: activeTeamMovements.flatMap(t => t.siteIds.map(shortName)),
      服务建议: plan.action,
      人工核验: plan.checks.map(c => ({ 景区: c.name, 已编组: c.assigned, 常规闭馆提示: c.closed })),
      预测衔接说明: notice,
      编组: activeTeamMovements.map(team => teamSummary(allocation.patrol.mutualPairs, team)),
      结果: {
        ...patrolSummary(scenario),
        入选点实测人次: activePatrolRow?.选中点实测人次 ?? null,
        全部实测人次: activePatrolRow?.全部实测人次 ?? null,
      },
      可选方案: scenarios.map(patrolSummary),
      ...(aggregate && {
        开发期加权关联份额百分比: scenarios.map(row => ({
          组数: row.teams, 双向分钟上限: row.minutes, 加权关联份额百分比: row.development.measured,
        })),
      }),
      说明: (isFuture ? '待核，仅有目标量，无实测评分。' :
        '实测关联份额为入选点客流占16点实测总量的比例，不代表新增人次。') +
        '双向车程为静态快照，出勤前须核验路况和开放状态。' +
        (aggregate ? '矩阵展示12月13日至17日开发期加权份额，编组对应所选单日。' : ''),
    } : {
      ...common, 总份数: budgetUnits, 辖区: selectedDistrict, 服务建议: districtAdvice, 预测衔接说明: notice,
      结果: {
        ...budgets.find(b => b.总份数 === budgetUnits),
        辖区分配份数: activeDistrictDetail?.assigned ?? null,
        辖区理想份数: activeDistrictDetail?.ideal ?? null,
        辖区缺口份数: activeDistrictDetail?.shortage ?? null,
        辖区富余份数: activeDistrictDetail?.surplus ?? null,
      },
      可选方案: budgets,
      说明: isFuture ? '待核，不提供事后错配率。' : '错配率为39辖区缺口份数之和除以机动总份数，越低越好。',
    };
    window.dispatchEvent(new CustomEvent('yumai:dispatch-state', { detail }));
  }, [isPatrol, date, activePatrolRow, activeMobileSummary, activeStrategy, sourceNote, compare,
    teams, minutes, activeTeamMovements, allocation.patrol.mutualPairs, scenario, scenarios,
    aggregate, isFuture, budgetUnits, selectedDistrict, budgets, activeDistrictDetail, focusedSite, plan, notice, districtAdvice]);

  return <div className="yma-stage-shell folio ac-view">
    <Heading<PrimaryScene> title="智能配置" tabs={{ patrol: '景区巡查', mobile: '跨区调配' }}
      active={scene} change={v => { setScene(v); setCompare(false); }}>
      <button onClick={() => setActiveModal('rail_v65')}>轨道对照</button>
      <button onClick={() => setActiveModal('checklist')}>核验清单</button>
      <Next go={() => onNavigate('home')}>回到山城</Next>
    </Heading>
    <div className="folio-board">
      <div className="folio-canvas">
        <div className="folio-options ac-top" onChangeCapture={() => setNotice('')}>
          <Pick label="日期" value={date} change={chooseDate}>
            {TARGET_DATES.map(d => <option key={d} value={d}>{dateName(d)}</option>)}
          </Pick>
          <Pick label="策略" value={activeStrategy} change={isPatrol ? setPatrolMethod : setMobileMethod}>
            {strategies.map(m => <option key={m.key} value={m.key}
              disabled={isFuture && m.key.startsWith('事后')}>{m.label}</option>)}
          </Pick>
          <div className="ac-controls" onClickCapture={() => setNotice('')}>
            {isPatrol ? <>
              <Steps label="巡查组数" items={TEAM_OPTIONS} value={teams} change={setTeams} unit=" 组"/>
              <span className="ac-direction" title="双向车程均须满足上限"><ArrowLeftRight size={19}/>双向上限</span>
              <Steps label="双向车程上限" items={LIMIT_OPTIONS} value={minutes} change={setMinutes} unit=" 分"/>
            </> : <>
              <Steps label="机动总量" items={BUDGET_OPTIONS} value={budgetUnits} change={setBudgetUnits} unit=" 份"/>
              {!isMobileFuture && !compare && <Steps label="地图图层" items={['分配份数', '缺口与富余']}
                value={isMapDiff ? '缺口与富余' : '分配份数'}
                change={v => setMobileMapLayer(v === '分配份数' ? 'assigned' : 'diff')}/>}
            </>}
          </div>
          <button className="ac-restore folio-link" title="恢复默认方案" aria-label="复位" onClick={restore}>
            <RotateCcw size={19}/><span>复位</span>
          </button>
          <Steps label="方案视图" items={['地图', isPatrol ? '三维对比' : '辖区对比']}
            value={compare ? (isPatrol ? '三维对比' : '辖区对比') : '地图'} change={v => setCompare(v !== '地图')}/>
        </div>
        {notice && <div className="ac-notice" role="status">
          <span>{notice}。</span>
          {isPatrol && !siteLinkageStatus.in16 && <button className="folio-link" onClick={() => {
            setScene('mobile'); setCompare(false); setSelectedDistrict(focusedSite.district);
          }}>看{focusedSite.district}调配</button>}
          <button className="ac-close" aria-label="关闭预测衔接说明" onClick={() => setNotice('')}>×</button>
        </div>}
        {!compare && <div className="ac-action" aria-live="polite">
          {isPatrol ? <>
            <span className="ac-plan">
              <b>{plan.retrospective ? '仅供复盘' : plan.member ? '巡查建议' : '优先巡查'}</b>
              <span>{plan.focus}</span><span>{plan.amount}</span>
            </span>
            <button className="ac-verify" onClick={() => setActiveModal('checklist')} title={plan.verification}>
              {plan.checks.length > 0
                ? <><span>{plan.inside.length ? '入组待核' : '组外待核'} {plan.inside.length || plan.outside.length} 处</span>
                  <span>{(plan.inside.length ? plan.inside : plan.outside).join('、')}</span></>
                : <span>出发前核对开放与路况</span>}
              <ChevronRight size={17}/>
            </button>
          </> : <span className="ac-plan"><b>{effectiveMobileMethod === '事后最小错配' ? '仅供复盘' : '服务建议'}</b>
            <span>{districtAdvice}</span></span>}
        </div>}
        {!compare ? (
          isPatrol ? <ChongqingSpatialMap key={'patrol-' + resetKey} geo={geo} patrolOverlay={patrolOverlay}
            selectedSiteId={focusedSite.siteId} onSelectSite={handleSelectSite} defaultZoomCore/> :
          <ChongqingSpatialMap key={'mobile-' + resetKey} geo={geo} districtValues={mobileDistrictMapValues} districtUnit="份"
            divergingMode={isMapDiff} selectedDistrict={selectedDistrict} onSelectDistrict={chooseDistrict}/>
        ) : isPatrol ? (
          <AllocationMatrix key={resetKey} scenarios={scenarios} selected={scenario} future={isPatrolFuture} aggregate={aggregate}
            onPick={r => { setTeams(r.teams); setMinutes(r.minutes); }}/>
        ) : (
          <PairPlot key={resetKey} rows={selectedDistrictRows} label="分配" reference={isMobileFuture ? '七日中位基准' : '事后理想份额'}
            unit="份" places={0} pending={isMobileFuture}/>
        )}
        <aside className="folio-rail ac-rail">
          <div className="folio-options ac-focus">
            {isPatrol ? compare ? <>
              {!isPatrolFuture && <Steps label="巡查统计范围" items={['当日', '开发期']}
                value={aggregate ? '开发期' : '当日'} change={v => setPatrolChartScope(v === '当日' ? 'single_day' : 'stage_agg')}/>}
              <span>{aggregate ? '12/13 – 12/17 · 加权' : teams + ' 组 · 双向 ' + minutes + ' 分钟'}</span>
            </> : <>
              <Pick label="景区" value={focusedSite.siteId} change={handleSelectSite}>
                {insights.sites.map(s => <option key={s.siteId} value={s.siteId}>{s.name}</option>)}
              </Pick>
              <span>{focusStatus}</span>
              <button className="folio-link" onClick={() => onNavigate('forecast', focusedSite.siteId, {
                siteId: focusedSite.siteId, date: patrolDate, model: effectivePatrolMethod,
              })}>回看预测</button>
            </> : <>
              <Pick label="辖区" value={selectedDistrict} change={chooseDistrict}>
                {insights.districts.map(d => <option key={d.district}>{d.district}</option>)}
              </Pick>
              <span>获配 <b>{formatNum(activeDistrictDetail?.assigned)}</b> 份</span>
              {activeDistrictDetail && !isMobileFuture && <span>{unitBalance(activeDistrictDetail)}</span>}
            </>}
          </div>
          {isPatrol && !compare ? <div className="ac-reading ac-goal" aria-live="polite">
            <span>{plan.retrospective ? '入选点实测' : '入选点目标'}</span>
            <strong>{formatNum(activePatrolRow?.目标量)}</strong> 人次
            <span className="ac-map-score">{isFuture ? '待实绩核验' : '实测关联 ' + formatPct(result.measured)}
              {!isFuture && result.base != null && result.measured != null && Math.abs(result.base-result.measured) < .005 ? ' · 与中位持平' : ''}
            </span>
          </div> : isFuture ? <div className="ac-reading" aria-live="polite">
            {isPatrol ? <>入选目标量 <strong>{formatNum(activePatrolRow?.目标量)}</strong> 人次</> :
              <>获配辖区 <strong>{formatNum(activeMobileSummary?.有配置区县数)}</strong> / 39</>}
            <span>待实绩核验</span>
          </div> : isPatrol ? (
            <DispatchReading metric={aggregate ? '加权关联份额' : '实测关联份额'}
              baseline={result.base} current={result.measured} name="七日中位"/>
          ) : (
            <DispatchReading metric="全市错配率" baseline={equalSplitSummary?.错配比例 ?? null}
              current={activeMobileSummary?.错配比例 ?? null} name="均分" reverse/>
          )}
          <button className="folio-reveal ac-details" aria-haspopup="dialog" onClick={() => setActiveModal('details')}>
            {isPatrol ? '查看编组 · ' + (activePatrolRow?.选中点数 ?? '—') + ' 处' : '查看 39 辖区分配'}<ChevronRight size={19}/>
          </button>
        </aside>
      </div>
    </div>
    {activeModal==='details'&&<Sheet title={isPatrol?'巡查方案':'辖区机动分配'} close={()=>setActiveModal(null)}>
      <div className="ac-sheet-info">{dateName(date)} · {activeStrategy} · {sourceNote} · CQ-v7.0</div>
      {isPatrol?<>
        <h3>{teams} 组巡查 · 双向各不超过 {minutes} 分钟</h3>
        <p className="ac-advice"><strong>{plan.action}</strong><br/>{plan.verification}。</p>
        {!plan.retrospective && <p>入选 {activePatrolRow?.选中点数} 处，{effectivePatrolMethod}目标量合计 {formatNum(activePatrolRow?.目标量,2)} 人次。目标量指入选景区的预计接待总量，不能视作可服务容量或新增客流。</p>}
        <p>每组最多 2 个点，各组不重叠。当前静态车程满足条件的点对有 {nPairs} 个。{patrolSensitivityNote}</p>
        <div className="ac-scroll"><table>
          <thead><tr><th>组别</th><th>巡查点</th><th>双向车程</th><th>{plan.retrospective ? '复盘权重' : '目标人次'}</th><th>实测人次</th><th>现场核验</th></tr></thead>
          <tbody>{activeTeamMovements.map(team=><tr key={team.groupNo}>
            <td><span className="ac-group-number"><i style={{ background: TEAM_COLORS[team.groupNo-1] }}/>{String(team.groupNo).padStart(2,'0')} 组</span></td>
            <td>{team.siteIds.map(id=><button key={id} className="folio-link" onClick={()=>{handleSelectSite(id);setCompare(false);setActiveModal(null);}}>{shortName(id)}</button>)}</td>
            <td>{pairTravel(allocation.patrol.mutualPairs, team.siteIds)}</td>
            <td>{formatNum(team.weight,2)}</td><td>{team.actualVisits==null?'待核':formatNum(team.actualVisits)}</td>
            <td>{plan.checks.filter(c => team.siteIds.includes(c.id)).map(c => c.name + '核开放或报送').join('、') || '核路况与开放'}</td>
          </tr>)}</tbody>
        </table></div>
        {!isPatrolFuture&&<p>关联份额 {formatPct(activePatrolRow?.关联份额)}，由入选点实测 {formatNum(activePatrolRow?.选中点实测人次)} 人次除以 16 点总实测 {formatNum(activePatrolRow?.全部实测人次)} 人次得到。七日中位基准 {formatPct(scenario.base)}，事后上限 {formatPct(scenario.upper)}，当前策略距上限差 {formatNum(activePatrolRow?.与上限差人次)} 人次。</p>}
        {isPatrolFuture && <p>入选目标量 {formatNum(activePatrolRow?.目标量,2)} 人次。待实绩核验，暂不计算关联份额。</p>}
        <p>{allocation.patrol.staticCaveat.replace('；','。')}</p>
        <p>{focusedSite.name} · {focusStatus}。{focusedSite.district}在跨区调配的当前档位（{mobileDate.slice(5)}，{budgetUnits} 份）获配 {formatNum(siteLinkageStatus.hostMobile?.assigned)} 份。</p>
        <div className="ac-sheet-actions">
          <button className="folio-link" onClick={()=>setActiveModal('checklist')}>核对出勤条件 →</button>
          <button className="folio-link" onClick={()=>{setCompare(true);setActiveModal(null);}}>对比九档方案 →</button>
        </div>
      </>:<>
        <p className="ac-advice"><strong>{districtAdvice}</strong></p>
        <p>增量服务按最大余数法分配，常驻服务保持不变。事后理想份额由各辖区实测人次占比乘以总量得到。错配率为各辖区缺口份数之和占总份数的比例。</p>
        <div className="ac-scroll"><table>
          <thead><tr><th>机动总量</th><th>获配辖区</th><th>错配份数</th><th>错配率</th><th>均分错配率</th></tr></thead>
          <tbody>{budgets.map(row => <tr key={row.总份数} className={row.总份数===budgetUnits ? 'is-selected' : ''}>
            <td><button className="folio-link" onClick={()=>setBudgetUnits(row.总份数)}>{row.总份数} 份</button></td>
            <td>{row.获配辖区数} / 39</td><td>{formatNum(row.错配份数,2)}</td>
            <td>{formatPct(row.错配率百分比)}</td><td>{formatPct(row.均分错配率百分比)}</td>
          </tr>)}</tbody>
        </table></div>
        {districtAlternatives.length > 0 && <>
          <h3>{selectedDistrict} · 策略对照</h3>
          <div className="ac-sheet-actions">
            {districtAlternatives.map(row => <button className="folio-link" key={row.method}
              aria-pressed={row.method === effectiveMobileMethod} onClick={() => setMobileMethod(row.method)}>
              {row.method}　{row.assigned} 份
            </button>)}
          </div>
        </>}
        <h3>逐区分配 · {budgetUnits} 份</h3>
        <div className="ac-scroll"><table>
          <thead><tr><th>辖区</th><th>分配份数</th><th>七日中位基准</th><th>事后理想份额</th><th>差额</th></tr></thead>
          <tbody>{activeDistrictRows.map(d=><tr key={d.district} className={d.district===selectedDistrict?'is-selected':''}>
            <td><button className="folio-link" onClick={()=>{setCompare(false);setSelectedDistrict(d.district);setActiveModal(null);}}>{d.district}</button></td>
            <td>{d.assigned}</td><td>{formatNum(medianDistrictMap[d.district])}</td>
            <td>{formatNum(d.ideal,2)}</td><td>{unitBalance(d)}</td>
          </tr>)}</tbody>
        </table></div>
      </>}
    </Sheet>}
    {activeModal==='checklist'&&<Sheet title="出勤核验清单" close={()=>setActiveModal(null)}>
      <h3>01　核对实际车程</h3>
      <p>{allocation.patrol.staticCaveat.replace('；','。')} 图中连线只表示同组关系，时间上限分别约束两个方向。</p>
      <h3>02　确认开放时间</h3>
      <p>{plan.verification}。核验常规闭馆、临时开放与活动安排。</p>
      {plan.checks.some(c => c.closed) && <p>常规闭馆提示涉及{plan.checks.filter(c => c.closed).map(c => c.name).join('、')}，以当日场馆公告为准。</p>}
      <h3>03　核对代表点</h3>
      <p>228 处景区中，有 18 处核验坐标。{allocation.patrol.excludedNodes.map(r=>r.name+'（'+r.siteId+'）').join('、')}的代表点与评定单元范围有差异，未计入 16 点巡查。</p>
      <h3>04　确认数据口径</h3>
      <p>关联份额仅描述入选点的实测客流占比。错配份数仅衡量整数分配与理想份额的偏离。两江新区、高新区与万盛经开区单列统计，江北、渝北归入两江新区。12 月 19 日待实绩，不提供事后评分。</p>
    </Sheet>}
    {activeModal==='rail_v65'&&<Sheet title="重庆轨道 · 同预算对照" close={()=>setActiveModal(null)}>
      <RailReview insights={insights}/>
    </Sheet>}
  </div>;
};
