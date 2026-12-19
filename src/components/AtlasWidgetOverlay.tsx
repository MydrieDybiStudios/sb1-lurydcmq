import {useLayoutEffect,useRef,useState} from 'react';
import {ExternalLink} from 'lucide-react';
import type {OilField} from '../types/field';

const e=0.0818191908426215;
const wgs84=(lat:number,lon:number)=>{
 const sin=Math.sin(lat*Math.PI/180);
 return [(lon+180)/360,.5-(Math.atanh(sin)-e*Math.atanh(e*sin))/(2*Math.PI)] as const;
};
const latitude=(target:number)=>{
 let lo=-85,hi=85;
 for(let i=0;i<37;i++){const mid=(lo+hi)/2;if(wgs84(mid,0)[1]>target)lo=mid;else hi=mid;}
 return (lo+hi)/2;
};
function avoidOverlap(points:{x:number;y:number}[],width:number,height:number){
 const placed:{x:number;y:number}[]=[];
 return points.map(p=>{
   const angles=[-Math.PI/2,Math.PI/2,0,Math.PI,Math.PI/4,-Math.PI/4,Math.PI*3/4,-Math.PI*3/4];
   const offsets=[[0,0],...[26,43,60,78,96].flatMap(r=>angles.map(a=>[Math.cos(a)*r,Math.sin(a)*r]))];
   const candidates=offsets.map(([x,y])=>({x:p.x+x,y:p.y+y}))
    .filter(c=>c.x>=29&&c.x<=width-29&&c.y>=38&&c.y<=height-65);
   const chosen=candidates.find(c=>placed.every(a=>Math.hypot(a.x-c.x,a.y-c.y)>=35))??candidates[0]??p;
   placed.push(chosen);return chosen;
 });
}
export default function AtlasWidgetOverlay({fields,zoom=8,onDetails}:{fields:OilField[];zoom?:number;onDetails:(field:OilField,button:HTMLButtonElement)=>void}){
 const host=useRef<HTMLDivElement>(null);
 const [size,setSize]=useState({width:0,height:0});
 useLayoutEffect(()=>{
  const el=host.current;if(!el)return;
  const measure=()=>setSize(prev=>prev.width===el.clientWidth&&prev.height===el.clientHeight?prev:{width:el.clientWidth,height:el.clientHeight});
  measure();const resize=new ResizeObserver(measure);resize.observe(el);return ()=>resize.disconnect();
 },[]);
 const {width,height}=size;
 const coords=fields.map(field=>wgs84(...field.coordinates));
 const xs=coords.map(c=>c[0]),ys=coords.map(c=>c[1]);
 const midX=(Math.min(...xs)+Math.max(...xs))/2,midY=(Math.min(...ys)+Math.max(...ys))/2;
 const fitX=(width-110)/Math.max(0.0000001,Math.max(...xs)-Math.min(...xs));
 const fitY=(height-126)/Math.max(0.0000001,Math.max(...ys)-Math.min(...ys));
 const level=Math.max(1,Math.min(zoom,Math.floor(Math.log2(Math.max(512,Math.min(fitX,fitY))/256))));
 const scale=256*2**level;
 const active=Boolean(width&&height&&fields.length);
 const anchor=coords.map(([x,y])=>({x:width/2+(x-midX)*scale,y:height/2+(y-midY)*scale}));
 const labels=avoidOverlap(anchor,width,height);
 const src=new URL('https://yandex.ru/map-widget/v1/');
 const openMap=new URL('https://yandex.ru/maps/');
 if(active){const ll=(midX*360-180).toFixed(6)+','+latitude(midY).toFixed(6);
  for(const url of [src,openMap]){url.searchParams.set('ll',ll);url.searchParams.set('z',String(level));}
 }
 return <div className="atlas-overlay-widget" ref={host} data-atlas-zoom={level}>
   {active&&<><iframe className="atlas-yandex atlas-yandex-overview" src={src.href} title="Обзорная карта Яндекса с метками атласа" tabIndex={-1} referrerPolicy="strict-origin-when-cross-origin" loading="lazy"/>
   <svg width={width} height={height} className="atlas-overlay-stems" aria-hidden="true">{labels.map((label,i)=>
    <g key={fields[i].id}><line x1={anchor[i].x} y1={anchor[i].y} x2={label.x} y2={label.y}/><circle cx={anchor[i].x} cy={anchor[i].y} r={3}/></g>)}</svg>
   <div role="group" aria-label="Метки на Яндекс Карте">{fields.map((field,i)=><button key={field.id} type="button" className="atlas-overlay-pin" data-museum={field.production.annual===0||undefined} style={{left:labels[i].x,top:labels[i].y}} aria-label={'Метка '+(i+1)+': '+field.name} title={field.name} onClick={event=>onDetails(field,event.currentTarget)}>{i+1}</button>)}</div>
   <a href={openMap.href} className="atlas-overlay-interactive" target="_blank" rel="noopener noreferrer">Открыть интерактивную карту <ExternalLink size={13} aria-hidden="true"/></a></>}
 </div>;
}
