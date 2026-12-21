import React from 'react';
import { X, Info, ShieldCheck } from 'lucide-react';

interface AttributionModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Giant-Screen Readable Model Provenance & Legal Attribution Modal (18–22px).
 */
export const AttributionModal: React.FC<AttributionModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-6 bg-black/68 backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="模型声明与素材署名说明"
    >
      <div
        className="w-full max-w-[820px] max-h-[86vh] overflow-y-auto rounded-3xl ym-stage-glass text-[#F7F3EB] p-9 space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/12 pb-5">
          <div>
            <div className="ym-font-mono text-[16px] tracking-[0.14em] text-[#F3C978] uppercase">
              PROVENANCE & ATTRIBUTION
            </div>
            <h2 className="ym-font-display text-[36px] font-bold mt-1">
              三维沙盘边界与素材署名
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer transition-colors"
            aria-label="关闭说明"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="space-y-5 text-[19px] leading-relaxed text-[#EFE8DC]/86">
          <div className="p-5 rounded-2xl bg-[#E5A33C]/12 border border-[#E5A33C]/32 flex items-start gap-3.5">
            <Info className="w-6 h-6 text-[#F3C978] shrink-0 mt-1" />
            <div>
              <strong className="text-[#FCFBF8]">艺术化微缩景观边界：</strong>
              首页三维重庆由本地 Blender 原工程（<code className="ym-font-mono text-[17px]">重庆奇观_53流畅漫游.blend</code>）
              采用原始网格、植被实例、贴图及动画曲线。地标位置与高差经过艺术处理，
              <strong>不作真实测绘地图或驾车距离测算</strong>。
            </div>
          </div>

          <section className="space-y-2">
            <h3 className="text-[22px] font-bold text-[#FCFBF8]">1. 大足龛像网格署名（非商业用途）</h3>
            <p className="text-[18px] text-[#EFE8DC]/80">
              <a href="./cq53/credits.md" target="_blank" className="underline text-[#f9d99b]" rel="noreferrer">完整署名与授权链接</a>　原作 Lionel — <em>Dazu Rock Carvings</em>（Zenodo 校验）：Model 2 / 3 / 4 / 5 采用 CC BY-NC 1.0；Model 12 采用 CC BY 4.0。
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-[22px] font-bold text-[#FCFBF8]">2. 地形底模与 PBR 材质</h3>
            <p className="text-[18px] text-[#EFE8DC]/80">
              轮廓与底模参考 DataV 重庆行政区划轮廓与 Mapzen Terrain Tiles（USGS SRTM / GMTED2010）；自然材质参考 Poly Haven（CC0）及 Greg Zaal city.exr；山体林木由原工程几何节点实例化导出。
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-[22px] font-bold text-[#FCFBF8]">3. 重庆城市影像来源</h3>
            <p className="text-[18px] text-[#EFE8DC]/80">
              首页沉浸影像完整保留本地 2560×1440 / 60 fps 原片（原作者：欧泡也很凶，原作品声明由 AI 生成），仅在用户主动播放时加载并自动暂停三维渲染。
            </p>
          </section>

          <div className="p-5 rounded-2xl bg-[#0D625B]/20 border border-[#0D625B]/38 flex items-start gap-3.5 text-[18px]">
            <ShieldCheck className="w-6 h-6 text-[#6CE3BE] shrink-0 mt-0.5" />
            <div>
              <strong className="text-[#FCFBF8]">数据合规与艺术辅助说明：</strong>
              主表为重庆 39 辖区 228 处公示景区日接待实测（CQ-v7.0）；部分篇章氛围底纹与地标艺术意象仅服务于视觉氛围，绝不替代真实地理坐标、三维几何或实证统计数据。
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
