import type { AllocationBundle, PatrolTierMovement } from '../types';

export const TEAM_OPTIONS = [3, 4, 5] as const;
export const LIMIT_OPTIONS = [20, 30, 40] as const;
export const BUDGET_OPTIONS = [50, 100, 150] as const;
export type TeamCount = typeof TEAM_OPTIONS[number];
export type TravelLimit = typeof LIMIT_OPTIONS[number];
export type Budget = typeof BUDGET_OPTIONS[number];

type Patrol = AllocationBundle['patrol'];
type Score = Patrol['scoreGrid'][number];
type Day = Patrol['dailyGrid'][number];

// Every point uses the recorded row for the requested strategy, day and constraints.
// Keep the five-day weighted scores separate from any individual day's routes.
export function getPatrolScenarios(patrol: Patrol, date: string, strategy: string) {
  const days = patrol.dailyGrid.filter(r => r.目标日 === date);
  const scores = patrol.scoreGrid.filter(r => r.阶段 === '开发回放');
  return TEAM_OPTIONS.flatMap(teams => LIMIT_OPTIONS.map(minutes => {
    const match = (r: Day | Score) => r.组数 === teams && r.双向分钟上限 === minutes;
    const sample = (method: string) => days.find(r => match(r) && r.方法 === method);
    const weighted = (method: string) =>
      scores.find(r => match(r) && r.方法 === method)?.总量加权关联份额 ?? null;
    return {
      teams, minutes, day: sample(strategy),
      base: sample('近七日中位')?.关联份额 ?? null,
      upper: sample('事后上限')?.关联份额 ?? null,
      development: {
        measured: weighted(strategy), base: weighted('近七日中位'), upper: weighted('事后上限'),
      },
    };
  }));
}

export type PatrolScenario = ReturnType<typeof getPatrolScenarios>[number];

export function comparePatrol(row: PatrolScenario, future: boolean, aggregate: boolean) {
  if (future) return { measured: row.day?.目标量 ?? null, base: null, upper: null };
  if (aggregate) return row.development;
  return { measured: row.day?.关联份额 ?? null, base: row.base, upper: row.upper };
}

export function patrolSummary(row: PatrolScenario) {
  return {
    组数: row.teams,
    双向分钟上限: row.minutes,
    入选点数: row.day?.选中点数 ?? null,
    实测关联份额百分比: row.day?.关联份额 ?? null,
    七日中位百分比: row.base,
    事后上限百分比: row.upper,
    目标人次: row.day?.目标量 ?? null,
  };
}

export function pairTravel(pairs: Patrol['mutualPairs'], siteIds: string[]) {
  if (siteIds.length < 2) return '单点驻守';
  const [a, b] = siteIds;
  const hit = pairs.find(p => (p.a === a && p.b === b) || (p.a === b && p.b === a));
  if (hit?.abMin == null || hit.baMin == null) return '无车程记录';
  const [outbound, inbound] = hit.a === a ? [hit.abMin, hit.baMin] : [hit.baMin, hit.abMin];
  return `${outbound.toFixed(1)} / ${inbound.toFixed(1)} 分钟`;
}

export function teamSummary(pairs: Patrol['mutualPairs'], team: PatrolTierMovement) {
  return {
    组号: team.groupNo,
    巡查点: team.siteNames,
    巡查点编号: team.siteIds,
    巡查权重人次: team.weight,
    核验提示: team.verifyHint,
    双向车程: pairTravel(pairs, team.siteIds),
    实测人次: team.actualVisits,
  };
}

export function budgetOptions(data: AllocationBundle['mobileResources'], date: string, method: string) {
  const sameDay = data.budgetSummary.filter(row => row.目标日 === date);
  return BUDGET_OPTIONS.map(units => {
    const find = (key: string) => sameDay.find(row => row.总份数 === units && row.方法 === key);
    const current = find(method);
    return {
      总份数: units,
      获配辖区数: current?.有配置区县数 ?? null,
      错配份数: current?.错配份数 ?? null,
      错配率百分比: current?.错配比例 ?? null,
      均分错配率百分比: find('均分')?.错配比例 ?? null,
    };
  });
}
