import type { EChartsOption } from 'echarts';

/**
 * Unified Academic & Chongqing Mountain-River Scientific Palette
 * Shared chart typography for Chongqing tourism analysis.
 */
export const SCI_PALETTE = {
  navy: '#203D56',      // Primary empirical ink / axis / under-prediction
  indigo: '#53527F',    // Reference baseline / raw point cloud
  mulberry: '#874E80',  // Kernel density / critical boundary
  rose: '#B6537B',      // Volume share diamond / positive deviation
  coral: '#DF7066',     // Tail alert / exceedance highlight
  gold: '#F2AC4C',      // Focal anchor diamond ◆
  jade: '#0E625C',      // Chongqing Jialing emerald (observed series)
  cinnabar: '#C43A28',  // Chongqing seal cinnabar (primary model / selected)
  axisLine: '#9FB0BC',
  gridLine: '#DFE6EC',
  bandRose: 'rgba(250, 233, 235, 0.85)',
  bandSlate: 'rgba(230, 238, 243, 0.88)',
  bandGold: 'rgba(242, 172, 76, 0.20)',
} as const;

export const STAGE_TOOLTIP: NonNullable<EChartsOption['tooltip']> = {
  backgroundColor: 'rgba(255, 255, 255, 0.97)',
  borderColor: 'rgba(32, 61, 86, 0.22)',
  borderWidth: 1.5,
  padding: [14, 18],
  textStyle: {
    color: '#101D22',
    fontSize: 19,
    lineHeight: 28,
    fontFamily: '"HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei UI", sans-serif',
  },
  extraCssText:
    'border-radius: 14px; box-shadow: 0 16px 40px -12px rgba(16, 29, 34, 0.22); backdrop-filter: blur(10px);',
};

export const STAGE_LEGEND: NonNullable<EChartsOption['legend']> = {
  top: 2,
  itemGap: 24,
  itemWidth: 18,
  itemHeight: 12,
  textStyle: {
    fontSize: 20,
    fontWeight: 600,
    color: '#203D56',
  },
};

export function stageAxisBase() {
  return {
    axisLine: {
      show: true,
      lineStyle: { color: SCI_PALETTE.axisLine, width: 1.4 },
    },
    axisTick: {
      show: true,
      length: 5,
      lineStyle: { color: SCI_PALETTE.axisLine, width: 1.2 },
    },
    axisLabel: {
      fontSize: 19,
      fontWeight: 600 as const,
      color: SCI_PALETTE.navy,
      margin: 12,
    },
    nameTextStyle: {
      fontSize: 21,
      fontWeight: 700 as const,
      color: '#101D22',
    },
    splitLine: {
      show: true,
      lineStyle: { color: SCI_PALETTE.gridLine, width: 1 },
    },
  };
}

