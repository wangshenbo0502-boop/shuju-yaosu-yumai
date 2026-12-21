import type {
  AllocationBundle,
  DevExperimentSequencesBundle,
  ForecastBundle,
  FullAnalysisDataset,
  GeoBundle,
  InsightsBundle,
  Sensitivity3DBundle,
} from './types';

let cachedDataset: FullAnalysisDataset | null = null;
let inflightPromise: Promise<FullAnalysisDataset> | null = null;

type FileInfo={name:string;bytes:number;sha256:string};
type Manifest={dataVersion:string;assertions:{allPassed:number|boolean};files:FileInfo[]};
const root='./analysis-data/';
let manifestPromise:Promise<Manifest>|undefined;
const parts=new Map<string,Promise<unknown>>();
async function readManifest(){
  const res=await fetch(root+'manifest.json',{cache:'no-cache'});
  if(!res.ok)throw Error('未找到数据清单');
  const data:Manifest=await res.json();
  if(data.dataVersion!=='CQ-v7.0'||!data.assertions?.allPassed||data.files?.length!==6)
    throw Error('数据版本或核验状态不符');
  return data;
}
async function checkedFile<T>(name:string):Promise<T>{
  const meta=await (manifestPromise??=readManifest().catch(err=>{manifestPromise=undefined;throw err;}));
  const file=meta.files.find(f=>f.name===name);
  if(!file)throw Error('数据清单缺少 '+name);
  const response=await fetch(root+name,{cache:'no-cache'});
  if(!response.ok)throw Error('无法读取 '+name);
  const bytes=await response.arrayBuffer();
  if(bytes.byteLength!==file.bytes)throw Error('数据不完整 · '+name);
  if(crypto.subtle){
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    const digest=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
    if(digest!==file.sha256)throw Error('数据校验未通过 · '+name);
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

function fetchJson<T>(name:string):Promise<T>{
  if(!parts.has(name))parts.set(name,checkedFile(name).catch(err=>{parts.delete(name);throw err;}));
  return parts.get(name)! as Promise<T>;
}
export function loadInsights(){
  return fetchJson<InsightsBundle>('insights_bundle.json');
}

export async function loadAnalysisDataset(forceReload = false): Promise<FullAnalysisDataset> {
  if(forceReload){manifestPromise=undefined;parts.clear();cachedDataset=null;}
  if (!forceReload && cachedDataset) {
    return cachedDataset;
  }
  if (!forceReload && inflightPromise) {
    return inflightPromise;
  }

  inflightPromise = Promise.all([
    fetchJson<GeoBundle>('cq_geo.json'),
    fetchJson<InsightsBundle>('insights_bundle.json'),
    fetchJson<ForecastBundle>('forecast_bundle.json'),
    fetchJson<AllocationBundle>('allocation_bundle.json'),
    fetchJson<Sensitivity3DBundle>('fig3d_sensitivity.json'),
    fetchJson<DevExperimentSequencesBundle>('dev_experiment_sequences.json'),
  ])
    .then(([geo, insights, forecast, allocation, sensitivity3d, devSequences]) => {
      if (!Array.isArray(insights.sites) || insights.sites.length === 0) {
        throw new Error('景区日接待序列为空，请先运行 build_analysis_data.py 生成离线数据包');
      }
      const bundle: FullAnalysisDataset = {
        geo,
        insights,
        forecast,
        allocation,
        sensitivity3d,
        devSequences,
      };
      cachedDataset = bundle;
      inflightPromise = null;
      return bundle;
    })
    .catch((err) => {
      inflightPromise = null;
      throw err;
    });

  return inflightPromise;
}

export function formatNum(val: number | null | undefined, digits = 0): string {
  if (val === null || val === undefined || Number.isNaN(val)) {
    return '—';
  }
  return val.toLocaleString('zh-CN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatPct(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || Number.isNaN(val)) {
    return '—';
  }
  return `${val.toFixed(digits)}%`;
}

export function formatSignedNum(val: number | null | undefined, digits = 0): string {
  if (val === null || val === undefined || Number.isNaN(val)) {
    return '—';
  }
  const prefix = val > 0 ? '+' : '';
  return `${prefix}${formatNum(val, digits)}`;
}
