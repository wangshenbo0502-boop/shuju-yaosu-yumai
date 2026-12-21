import type { AllocationBundle, PatrolTierMovement, ForecastChoice } from '../types';
import { formatNum } from '../dataLoader';
import { LIMIT_OPTIONS, TEAM_OPTIONS, pairTravel, type TeamCount, type TravelLimit } from './AllocationScenarios';

export type ForecastSelection = ForecastChoice;

type Patrol = AllocationBundle['patrol'];
type Request = ForecastSelection & { teams: TeamCount; minutes: TravelLimit };
const fallback = '降幅保护';

// Only use rows that have already been computed. Prefer the published tier,
// then the fewest changes to the available groups and the two-way time limit.
export function resolveForecast(data: AllocationBundle, input: ForecastSelection): Request {
  const available = data.patrol.dailyGrid.filter(day => day.方法 !== '事后上限');
  const dates = [...new Set(available.map(day => day.目标日))].sort();
  const date = dates.includes(input.date) ? input.date : dates.at(-1)!;
  const model = available.some(d => d.目标日 === date && d.方法 === input.model)
    && data.mobileResources.budgetSummary.some(d => d.目标日 === date && d.方法 === input.model)
    ? input.model : fallback;
  const matches = (data.patrol.allTierMovements ?? []).filter(m =>
    m.targetDate === date && m.method === model && m.siteIds.includes(input.siteId));
  const tiers = TEAM_OPTIONS.flatMap(teams => LIMIT_OPTIONS.map(minutes => ({
    teams, minutes,
    order: Math.abs(teams - 4) * 2 + Math.abs(minutes - 30) / 10,
  }))).sort((a,b) => a.order - b.order);
  const tier = tiers.find(t => matches.some(m => m.teams === t.teams && m.minutes === t.minutes));
  return { siteId: input.siteId, date, model, teams: tier?.teams ?? 4, minutes: tier?.minutes ?? 30 };
}

export function receipt(input: ForecastSelection, resolved: Request, patrol: Patrol, name: string) {
  const notes: string[] = [];
  if (input.date !== resolved.date) notes.push(input.date + ' 无配置记录，已选 ' + resolved.date);
  if (input.model !== resolved.model) notes.push('“' + input.model + '”暂无对应调度方案，改用“' + resolved.model + '”');
  if (!patrol.nodes.some(s => s.siteId === input.siteId)) {
    notes.push(name + '不在 16 处巡查点内，可查看所在辖区的服务调配');
  } else if (resolved.teams !== 4 || resolved.minutes !== 30) {
    notes.push('为纳入' + name + '，已选 ' + resolved.teams + ' 组、双向 ' + resolved.minutes + ' 分钟档');
  } else if (!(patrol.allTierMovements ?? []).some(m => m.method === resolved.model
      && m.targetDate === resolved.date && m.siteIds.includes(input.siteId))) {
    notes.push(name + '未入选当天该策略的九档编组，当前显示 4 组、双向 30 分钟方案');
  }
  return notes.join('。');
}

export function patrolGuidance(
  data: Patrol, moves: PatrolTierMovement[], date: string, method: string, minutes: number, siteId: string,
) {
  const compact = (id: string) => data.nodes.find(n => n.siteId === id)?.repName
    .replace(/^重庆(?=中国|市人民|自然博物馆)/, '').replace('中国三峡', '三峡') ?? id;
  const member = moves.find(m => m.siteIds.includes(siteId));
  const team = member ?? [...moves].sort((a,b) => b.weight - a.weight)[0];
  const ids = new Set(moves.flatMap(m => m.siteIds));
  const checks = data.nodeDailyValues.filter(r => r.目标日 === date && (r.常规闭馆提示 || r.需人工核对))
    .map(r => ({ id:r.序列, name:compact(r.序列), assigned:ids.has(r.序列), closed:!!r.常规闭馆提示 }))
    .sort((a,b) => Number(b.assigned) - Number(a.assigned));
  const inside = checks.filter(r => r.assigned).map(r => r.name);
  const outside = checks.filter(r => !r.assigned).map(r => r.name);
  const retrospective = method === '事后上限';
  const names = team?.siteIds.map(compact).join('、') ?? '';
  const focus = team ? '第 ' + team.groupNo + ' 组 · ' + names : '';
  const quantity = retrospective ? '实测 ' : method === fallback ? '预计接待约 ' : '基准目标约 ';
  const amount = team ? quantity + formatNum(team.weight) + ' 人次' : '';
  const route = team && team.siteIds.length > 1
    ? '两向静态车程为 ' + pairTravel(data.mutualPairs, team.siteIds) + '，出发前核对开放情况并确认每个方向均不超过 ' + minutes + ' 分钟'
    : '安排单点值守，出发前核对开放状态和现场通行条件';
  const action = !team ? '没有可用编组，请核对目标日和策略。' : retrospective
    ? focus + '，' + amount + '。事后上限使用已知实绩，只用于复盘。'
    : '建议第 ' + team.groupNo + ' 组到' + names + '，按约 ' + formatNum(team.weight) + ' 人次的接待需求准备入口引导与分流。' + route + '。';
  const verification = [
    inside.length ? '需核对开放或报送的入组点有' + inside.join('、') : '',
    outside.length ? '未入组的待核点有' + outside.join('、') : '',
  ].filter(Boolean).join('。') || '当日没有额外核验标记，仍需确认实际开放和路况';
  return { member, team, focus, amount, retrospective, checks, inside, outside, action, verification };
}

export function mobileGuidance(district: string, assigned: number | undefined, method: string) {
  if (assigned == null) return '该辖区暂无分配记录。';
  if (method === '事后最小错配') return district + '的 ' + assigned + ' 份按实绩回算，仅用于复盘。';
  if (assigned === 0) return district + '本档未分到增量服务，维持常驻服务并复核现场需求。';
  return district + '获配 ' + assigned + ' 份机动服务，可按现场排队情况支援问询和分流，保留常驻服务。';
}
