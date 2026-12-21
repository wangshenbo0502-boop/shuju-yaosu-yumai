export type AnalysisPageKey = 'insights' | 'forecast' | 'allocation';
export type NavTargetKey = 'home' | AnalysisPageKey;
export type ForecastChoice={siteId:string;date:string;model:string};

export type AnalysisProps = {
  page: AnalysisPageKey;
  siteId?: string;
  initialForecast?: ForecastChoice;
  onNavigate: (page: NavTargetKey, siteId?: string, forecast?:ForecastChoice) => void;
};

export interface GeoDistrict {
  adminName: string;
  cqDistrict: string | null;
  center: [number, number];
  rings: [number, number][][];
  mappingNote: string | null;
}

export interface FunctionalZoneAnchor {
  cqDistrict: string;
  anchor: [number, number];
  hostNote: string;
}

export interface VerifiedCoordSite {
  siteId: string;
  name: string;
  repName: string;
  district: string;
  catalogDistrict: string | null;
  grade: string | null;
  category: string | null;
  lat: number;
  lon: number;
  limitNote: string | null;
  inPatrol16: boolean;
}

export interface GeoBundle {
  source: string;
  bounds: { minLon: number; maxLon: number; minLat: number; maxLat: number };
  outerRings: [number, number][][];
  districts: GeoDistrict[];
  functionalZones: FunctionalZoneAnchor[];
  rivers: Record<string, [number, number][] | [number, number][][]>;
  verifiedSites: VerifiedCoordSite[];
  coordPolicy: string;
}

export interface SiteDailyObs {
  date: string;
  visits: number | null;
  firstSeen: string | null;
  recordId: string | null;
}

export interface SiteProfile {
  siteId: string;
  name: string;
  district: string;
  batch: string;
  catalogRelation: string;
  catalogName: string | null;
  catalogDistrict: string | null;
  grade: string | null;
  openType: string | null;
  paidType: string | null;
  repName: string | null;
  lat: number | null;
  lon: number | null;
  category: string | null;
  repLimit: string | null;
  mondayRule: boolean;
  venueOpenNote: string | null;
  firstDate: string;
  lastDate: string;
  days: number;
  positiveDays: number;
  zeroDays: number;
  totalVisits: number;
  medianVisits: number;
  maxVisits: number;
  allZero: boolean;
  auditTag: string;
  reread18: number;
  revision18: number;
  daily: SiteDailyObs[];
}

export interface DistrictSummary {
  district: string;
  areaCode: string;
  siteCount: number;
  activeSites: number;
  allZeroSites: number;
  total10dVisits: number;
  visits18First: number;
  visits18Reread: number;
  revision18: number;
  daily: { date: string; visits: number }[];
}

export interface Fig3DDistributionData {
  meta: {
    window: string;
    method: string;
    zeroPolicy: string;
    defaultBandwidth: string;
  };
  xGridLog10: number[];
  xTicks: { value: number; label: string }[];
  dates: string[];
  yFineGrid?: number[];
  dailyStats: {
    date: string;
    shortDate: string;
    weekday: string;
    isWeekend: boolean;
    totalSites: number;
    positiveSites: number;
    zeroSites: number;
    zeroRatePct: number;
    totalVisits: number;
    medianPositive: number;
    p90Positive: number;
    maxVisits: number;
    maxSiteName: string;
    ge5000Count: number;
    ge5000CountPctAll: number;
    ge5000CountPctPos: number;
    ge5000VolumePct: number;
    ge3000Count: number;
    ge3000CountPctAll: number;
    ge3000VolumePct: number;
    top5VolumePct: number;
  }[];
  surfaces: {
    volumeWeighted: Record<string, number[][]>;
    countWeighted: Record<string, number[][]>;
  };
  fineSurfaces?: {
    volumeWeighted: Record<string, number[][]>;
    countWeighted: Record<string, number[][]>;
  };
  peakVolume022: {
    dayIdx: number;
    date: string;
    xIdx: number;
    log10Scale: number;
    approxVisits: number;
    density: number;
  };
}

export interface InsightsBundle {
  version: string;
  overviewMetrics: {
    scenicSites: number;
    scenicOriginal25: number;
    scenicExtended203: number;
    scenicSiteDays: number;
    scenicSnapshots: number;
    jurisdictions: number;
    jurisdictionDayPairs: number;
    jurisdictionZeroDiffPairs: number;
    zeroSiteDays: number;
    allZeroSites: number;
    activePositiveSites: number;
    verifiedCoordSites: number;
    museumSites: number;
    museumSiteDays: number;
    museumJurisdictions: number;
    sameNameOverlapSites: number;
    sameNameEqualPairs: number;
    wanshengReports: number;
    wanshengRawItems: number;
    wanshengValidPeriods: number;
    visits18First: number;
    visits18Reread: number;
    common10dTotalVisits: number;
    top10Share10dPct: number;
    top20Share10dPct: number;
  };
  auditSummary: Record<string, unknown>[];
  catalogRelationCounts: { 名录关系: string; 点数: number }[];
  zeroAuditCounts: { 核对项: string; 点数: number }[];
  revisions18: {
    批次: string;
    序列: string;
    区县: string;
    公示名称: string;
    采集时间: string;
    统计日: string;
    人次: number;
    首见时间: string;
    首见人次: number;
    变化: number;
    层级: string;
  }[];
  versionSummary: Record<string, unknown>[];
  calendarConflicts: {
    目标日: string;
    序列: string;
    公示名称: string;
    区县: string;
    实测: number | null;
    主预测: number;
    首见时间: string | null;
  }[];
  sameNameOverlapSample: {
    序列: string;
    同名景区序列: string;
    区县: string;
    公示名称: string;
    观览人次: number;
    接待人次: number;
    完全相等: number;
  }[];
  cityDaily: {
    date: string;
    siteCount: number;
    scenicVisits: number;
    scenicPositiveSites: number;
    scenicZeroSites: number;
    scenicRereadVisits: number | null;
    museumCount: number | null;
    museumVisits: number | null;
  }[];
  districts: DistrictSummary[];
  sites: SiteProfile[];
  lorenzTop: {
    序列: string;
    公示名称: string;
    区县: string;
    接待人次: number;
    cumSharePct: number;
    siteRankPct: number;
  }[];
  lorenzCurve: {
    rank: number;
    siteId?: string;
    name?: string;
    visits10d?: number;
    sitePct: number;
    visitPct: number;
  }[];
  weatherDaily: {
    日期: string;
    meanTempNear: number;
    meanTemp48h: number;
    meanRainNear: number;
    maxRainNear: number;
    meanRain48h: number;
    rainySites48h: number;
  }[];
  weatherSiteGrid: Record<string, unknown>[];
  precipDiagnostics: {
    阶段: string;
    提前48小时预报降水: string;
    方法: string;
    点日: number;
    点位数: number;
    实测合计: number;
    WAPE: number;
    等点WAPE: number;
    MAE: number;
    RMSE: number;
    偏差率: number;
  }[];
  wanshengPeriods: {
    天数: number;
    起日: string;
    止日: string;
    范围: string;
    指标: string;
    统计期末月: string;
    年份: number;
    期末月序: number;
    单位: string;
    本期来源: string;
    取值方式: string;
    实绩: number;
    保守发布日: string;
  }[];
  wanshengYearbook: Record<string, unknown>[];
  wanshengReconcile: {
    统计年: number;
    年鉴指标: string;
    月报指标: string;
    单位: string;
    年鉴值: number;
    十二月累计: number;
    差额: number;
    使用限制: string;
  }[];
  wanshengTicketCheck: {
    统计年: number;
    黑山谷门票收入万元: number;
    龙鳞石海门票收入万元: number;
    旅游门票收入万元: number;
    两景区票收合计万元: number;
    与专表差额万元: number;
  }[];
  wanshengAnomalySummary: { 异常原因: string; 条数: number }[];
  dataCatalog: {
    表名: string;
    记录数: number;
    字段数: number;
    主键: string;
    粒度: string;
    出处: string;
    使用限制: string;
    文件SHA256: string;
  }[];
  fieldDictionary: {
    表名: string;
    字段: string;
    主键成员: number;
    非空: number;
    空白: number;
    定义: string;
  }[];
  fig3dDistribution: Fig3DDistributionData;
  supplementalV65: {
    disclaimer: string;
    onlineAttention?: {
      version: string;
      source: string;
      coverage: string;
      boundary: string;
      monthlySeries: {
        ym: string;
        siteDays: number;
        totalViews: number;
        enViews: number;
        meanDaily: number;
        medianDaily: number;
      }[];
      seasonalMonthProfile: {
        month: number;
        siteDays: number;
        meanViews: number;
        medianViews: number;
        p75Views: number;
      }[];
    };
    holidayEffect?: {
      version: string;
      note: string;
      rows: {
        节日: string;
        匹配景点日: number;
        浏览次数: number;
        基准合计: number;
        相对变化百分比: number;
        高于基准行占比: number;
      }[];
    };
    leadLagCheck?: {
      totalTests: number;
      minAdjustedP: number;
      significantCount: number;
      conclusion: string;
      sampleRows: Record<string, unknown>[];
    };
    railTransit?: {
      version: string;
      coverage: string;
      backtestSummary: string;
      lines: {
        line_key: string;
        line: string;
        days: number;
        meanVolume: number;
        maxVolume: number;
        restMean: number;
        workMean: number;
      }[];
      sameBudget: {
        预算百分比: number;
        分配方法: string;
        天数: number;
        线路日数: number;
        累计额外运力万人次: number;
        缺口万人次: number;
        冗余万人次: number;
        严重缺口线路日: number;
        损失4比1: number;
        较同比例损失降幅百分比: number;
      }[];
      regretTradeoff: Record<string, unknown>[];
    };
    macroAndSamples?: {
      yearbookDistricts: Record<string, unknown>[];
      inboundHistory: {
        年份: number;
        接待入境旅游人数人次: number;
        国际旅游收入万美元: number;
        入境人均逗留天数: number;
      }[];
      tongnanMonthly: Record<string, unknown>[];
      ticketSample: Record<string, unknown>[];
      authConclusion: string;
    };
  };
}

export interface SiteReplayEntry {
  targetDate: string;
  phase: string;
  cutoffDate: string;
  histDays: number;
  histPosDays: number;
  histCenter: number | null;
  needManualCheck: boolean;
  mondayClosedHint: boolean;
  allZeroHist: boolean;
  mode: string;
  lower90: number | null;
  upper90: number | null;
  calibRows: number;
  calibCutoff: string;
  actualFirst: number | null;
  actualReread: number | null;
  preds: Record<string, number>;
}

export interface ForecastScoreRow {
  阶段?: string;
  分组?: string;
  目标日?: string;
  栏目?: string;
  公示版本?: string;
  范围?: string;
  方法: string;
  点日: number;
  点位数: number;
  日期数: number;
  实测合计: number;
  等点计入数: number;
  WAPE: number;
  等点WAPE: number;
  MAE: number;
  RMSE: number;
  偏差率: number;
  总绝对误差: number;
  总少估: number;
  总多估: number;
}

export interface ForecastBundle {
  version: string;
  sealSummary: Record<string, unknown>;
  holdoutVerdict: {
    主方法: string;
    主比较: string;
    两项均未变差: boolean;
    保守读法: string;
    样本日: string;
    公示实测合计: number;
    主方法WAPE: number;
    近七日中位WAPE: number;
  };
  museumSeal: Record<string, unknown>;
  methods: string[];
  spotlightCases: {
    caseId: string;
    siteId: string;
    targetDate: string;
    tag: string;
    summary: string;
  }[];
  scoreWindow: ForecastScoreRow[];
  scoreDaily: ForecastScoreRow[];
  scoreVersions18: ForecastScoreRow[];
  intervalReview: {
    阶段: string;
    分组: string;
    全部点日: number;
    有带点日: number;
    命中: number;
    命中率: number;
    平均宽度: number;
    平均区间分数: number;
    超过上界: number;
    低于下界: number;
  }[];
  intervalVersions18: {
    公示版本: string;
    目标日: string;
    全部点日: number;
    有带点日: number;
    命中: number;
    命中百分比: number;
    平均宽度: number;
    超上界: number;
    低下界: number;
  }[];
  winLossTail: {
    阶段: string;
    主方法: string;
    对照: string;
    点日: number;
    实测非零点日: number;
    主方法WAPE: number;
    对照WAPE: number;
    相对对照少错人次: number;
    主胜: number;
    持平: number;
    对照胜: number;
    正实测中位绝对百分误差: number;
    误差前五点日贡献百分比: number;
    误差前十点日贡献百分比: number;
  }[];
  leaveOneOutSummary: {
    阶段: string;
    对照: string;
    逐一移除: string;
    可比较组数: number;
    最小改善百分点: number;
    最大改善百分点: number;
    改善的组数: number;
    变差的组数: number;
    最小改善时移除: string;
    最大改善时移除: string;
  }[];
  devLeaveOneOut: {
    剔除维度: string;
    被剔除: string;
    剩余样本: number;
    七日中位WAPE: number;
    主预测WAPE: number;
    相对基准下降百分点: number;
  }[];
  districtScores: ForecastScoreRow[];
  statusErrorContrib: {
    阶段: string;
    分组字段: string;
    取值: string;
    点日: number;
    实测合计: number;
    预测合计: number;
    绝对误差合计: number;
    占总绝对误差百分比: number;
    使用时点: string;
  }[];
  legacyDayAheadScore: ForecastScoreRow[];
  legacyDayAheadPoints: Record<string, unknown>[];
  museumTransferScore: ForecastScoreRow[];
  replayBySite: Record<string, SiteReplayEntry[]>;
  monthlyWansheng: {
    replay: {
      时点假设: string;
      阶段: string;
      范围: string;
      指标: string;
      期末月: string;
      起日: string;
      止日: string;
      统计期种类: string;
      单位: string;
      预测截点: string;
      最新使用发布日期: string;
      最近可见统计期: string;
      同比因子: number;
      最近可见期: number;
      前一年同期: number;
      过去三年同期中位: number;
      最新累计同比修正: number;
      同期稳健增长: number;
      实绩: number;
      真实值口径: string;
    }[];
    scores: {
      时点假设: string;
      范围: string;
      指标: string;
      阶段: string;
      单位: string;
      范围筛选: string;
      方法: string;
      统计期数: number;
      首期: string;
      末期: string;
      实际合计: number;
      WAPE: number;
      MAE: number;
      RMSE: number;
      偏差率: number;
      优于去年同期的期数: number;
    }[];
    unreleasedEstimates: {
      范围: string;
      指标: string;
      期末月: string;
      起日: string;
      止日: string;
      签发性质: string;
      预测截点: string;
      最新使用发布日期: string;
      同比因子: number;
      前一年同期: number;
      最新累计同比修正: number;
      同期稳健增长: number;
      单位: string;
    }[];
  };
}

export interface Sensitivity3DBundle {
  meta: {
    scope: string;
    script: string;
    inputCutoff: string;
    evalWindow: string;
    totalActual: number;
    holdoutTouched: boolean;
    sealedPoint: { tau: number; rho: number; gamma: number; wape: number };
    benchmarks: { median7: number; crossDistrictRidge: number; lastKnown: number };
  };
  tauVsRho: {
    xLabel: string;
    yLabel: string;
    zLabel: string;
    xValues: number[];
    yValues: number[];
    wapeGrid: number[][];
    biasGrid: number[][];
    sealedIndex: { xIdx: number; yIdx: number };
    zMin: number;
    zMax: number;
    isolines: Record<
      string,
      { level: number; label: string; paths: [number, number][][] }
    >;
  };
  tauVsGamma: {
    xLabel: string;
    yLabel: string;
    zLabel: string;
    xValues: number[];
    yValues: number[];
    wapeGrid: number[][];
    biasGrid: number[][];
    sealedIndex: { xIdx: number; yIdx: number };
    zMin: number;
    zMax: number;
  };
}

export interface DevExperimentSequenceItem {
  /** siteId */
  s: string;
  /** targetDate (2026-12-13..17) */
  d: string;
  closed: boolean;
  /** actual reception */
  y: number;
  med7: number;
  last: number;
  sealed: number;
  /** [daysAgoFromEnd, sameRestInt, value][] */
  obs: [number, number, number][];
}

export interface DevExperimentSequencesBundle {
  scope: string;
  totalActual: number;
  sealedWape: number;
  median7Wape: number;
  lastKnownWape: number;
  sequences: DevExperimentSequenceItem[];
}

export interface PatrolTierMovement {
  targetDate: string;
  phase: string;
  teams: number;
  minutes: number;
  method: string;
  groupNo: number;
  siteCombo: string;
  siteIds: string[];
  siteNames: string;
  stopCount: number;
  weight: number;
  actualVisits: number | null;
  verifyHint: string;
  provenance: 'sealed' | 'recomputed';
}

export interface MobileTierDistrictDetail {
  targetDate: string;
  phase: string;
  units: number;
  district: string;
  method: string;
  assigned: number;
  ideal: number | null;
  shortage: number | null;
  surplus: number | null;
  provenance: 'sealed' | 'recomputed';
}

export interface AllocationBundle {
  version: string;
  supplementScript?: string;
  patrol: {
    policyNote: string;
    detailRule: string;
    staticCaveat: string;
    nodes: {
      siteId: string;
      name: string;
      repName: string;
      district: string;
      lat: number;
      lon: number;
      mondayClosed: boolean;
    }[];
    excludedNodes: {
      siteId: string;
      name: string;
      district: string;
      reason: string;
    }[];
    mutualPairs: {
      a: string;
      b: string;
      ok20: boolean;
      ok30: boolean;
      ok40: boolean;
      abMin: number | null;
      baMin: number | null;
    }[];
    directedEdgesCount: number;
    scoreGrid: {
      阶段: string;
      组数: number;
      双向分钟上限: number;
      方法: string;
      日期数: number;
      选中点人次: number;
      总人次: number;
      上限人次: number;
      距上限人次: number;
      总量加权关联份额: number;
    }[];
    dailyGrid: {
      目标日: string;
      阶段: string;
      组数: number;
      双向分钟上限: number;
      方法: string;
      选中点数: number;
      目标量: number;
      全部实测人次: number | null;
      选中点实测人次: number | null;
      关联份额: number | null;
      事后上限人次: number | null;
      与上限差人次: number | null;
    }[];
    fourGroupDetails: {
      目标日: string;
      阶段: string;
      方法: string;
      组号: number;
      点位组合: string;
      巡查点: string;
      单组点数: number;
      来源权重: number;
      关联实测人次: number | null;
      核对提示: string;
    }[];
    allTierMovements?: PatrolTierMovement[];
    nodeDailyValues: {
      目标日: string;
      阶段: string;
      序列: string;
      区县: string;
      公示名称: string;
      常规闭馆提示: number;
      需人工核对: number;
      近七日中位: number;
      最近已知: number;
      上周同日或中位: number;
      降幅保护: number;
      实测: number | null;
    }[];
  };
  mobileResources: {
    policyNote: string;
    detailRule: string;
    budgetSummary: {
      阶段: string;
      目标日: string;
      方法: string;
      总份数: number;
      实际分配: number;
      错配份数: number | null;
      错配比例: number | null;
      有配置区县数: number;
    }[];
    hundredUnitDetails: {
      阶段: string;
      目标日: string;
      区县: string;
      方法: string;
      分配份数: number;
      事后理想份数: number | null;
      缺口份数: number | null;
      富余份数: number | null;
    }[];
    allTierDistrictDetails?: MobileTierDistrictDetail[];
    districtDailyTotals: {
      目标日: string;
      阶段: string;
      区县: string;
      近七日中位: number;
      最近已知: number;
      上周同日或中位: number;
      降幅保护: number;
      实测: number | null;
    }[];
  };
}

export interface FullAnalysisDataset {
  geo: GeoBundle;
  insights: InsightsBundle;
  forecast: ForecastBundle;
  allocation: AllocationBundle;
  sensitivity3d: Sensitivity3DBundle;
  devSequences: DevExperimentSequencesBundle;
}
