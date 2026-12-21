import {Vector3} from 'three';
import source from './places.json';

// The model is a diorama. These are authored scene coordinates, never map coordinates.
const linked:Record<number,string>={1:'CQ01',6:'CQ05',7:'CQ12',8:'CQ13'};
const blurbs=[
  '两江交汇，群山环抱。',
  '在嘉陵江边，沿石阶穿过层层吊脚楼。',
  '循着钟面望去，街道从碑下伸向四方。',
  '高楼从层层坡地上升起，脚下是临江的老街。',
  '沿红色桥塔抬头，细密的拉索在江面铺开。',
  '穿过一孔孔桥影，看两岸楼群在水面相接。',
  '沿着宝顶山的崖壁，读一段石刻里的巴渝往事。',
  '走下天坑，仰望山谷里横跨两岸的石桥。',
  '走进武隆山腹，看一滴水如何塑出石幔。',
  '拾级而上，塔檐一层层挑出林梢。',
  '楼阁依着山脊展开，重檐之下是满山苍翠。',
  '坡地、台阶与屋檐，把街巷叠成一幅山城剖面。',
  '楼阁沿着城墙错落，脚下就是水道。',
  '从临水的关门往里看，城与山在此相接。',
  '两岸山势渐收，关楼守在江水转弯处。',
  '视线沿江而下，两座楼阁遥相呼应。',
  '沿林间小径入山，听一段溪涧水声。',
  '贴着崖壁，栈道一路伸向谷底的跌水。',
  '从山麓望向林冠，层层绿意覆上崖壁。',
  '一条空中连廊，把临江的塔楼串在一起。',
  '看轨道穿过楼体，山城的高差在这里成了风景。',
  '隔江望去，临水的玻璃立面如同层叠的晶体。',
  '从石刻崖壁向上，院落与山林相接。',
  '沿山势伸展的关墙，藏在峡谷背后的高处。',
  '长垣随岸线转折，把几座关楼连在一起。',
];

export function fromSurvey(x:number,y:number,z:number){
  return new Vector3((x-1360)*.01,(765-y)*.02,(z+42)*.01/Math.cos(Math.PI/6));
}
export const locations=source.places.map(p=>({
  ...p, center:fromSurvey(p.x,p.y,p.z), siteId:linked[p.id]??null, text:blurbs[p.id]
}));
export type Landmark=typeof locations[number];
export const landmarks=locations.slice(1);
export function placeOf(site?:string|null){
  return site ? landmarks.find(p=>p.siteId===site)??null : null;
}
const collection:Record<string,string>=source.objects;

// Match the Blender operator's collection/name tests before testing the authored
// ellipses. A click on a facade works independently of the label layer.
export function classifyHit(point:Vector3,name:string):Landmark|null{
  const x=1360+point.x*100,y=765-point.y*50;
  const group=collection[name];
  if(group==='11')return locations[19];
  if(group==='12')return locations[21];
  if(group==='13')return locations[20];
  if(group==='04')return locations[1];
  if(group==='03'){
    if(/^(解放碑|步行街|广场)/.test(name))return locations[2];
    return locations[x>1240?2:y>852?11:3];
  }
  if(group==='06'){
    if(/^(步行桥|多墩平桥|平桥|滨江步桥|步桥)/.test(name))return locations[5];
    if(/^(千厮门|六号线|斜拉桥|轨道|江北接线|临江路|江北桥头|小什字街|跨江大桥)/.test(name))return locations[4];
    if(name.startsWith('剧院'))return locations[21];
    if(name.includes('沿江'))return locations[x<1240?1:2];
    if(x>1424&&y>665)return locations[5];
  }
  if(/^(后山|后关)/.test(name)||(name.includes('关墙')&&y<400))return locations[23];
  if(group==='07'){
    if(/^(双阁|江尾)/.test(name))return locations[15];
    if(y<731)return locations[12];
    if(x>2156)return locations[14];
    if(x>1830||/^(长垣|沿江长垣)/.test(name))return locations[24];
    return locations[13];
  }
  if(group==='09')return locations[name.includes('僧舍')||name.includes('入寺')?22:x>865?11:6];
  if(group==='05'){
    if(y>1030&&x<934)return locations[18];
    if(/^(宝顶|僧舍|香坊)/.test(name))return locations[22];
    if(y<600)return locations[x>1380?9:10];
    return locations[x<1700?11:15];
  }
  if(group==='08'){
    if(x>2086&&y<760)return locations[8];
    if(x>1100&&y>953)return locations[16];
    if(/^(官驿|天福官驿|跌水|悬崖栈道)/.test(name))return locations[17];
    if(x<824&&y<520)return locations[y<390?7:17];
  }
  if(group==='02'||name==='river')return null;
  let best:Landmark|null=null,score=1;
  for(const site of landmarks){
    const d=Math.hypot((x-site.x)/site.rx,(y-site.y)/site.ry);
    if(d<=score){score=d;best=site;}
  }
  return best;
}

