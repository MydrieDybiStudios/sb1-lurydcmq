import {useCallback,useRef,useState} from 'react';
import type {OilField} from '../types/field';
import {ChevronRight,ExternalLink,Landmark,MapPin} from 'lucide-react';
import FieldDetailsModal from './FieldDetailsModal';
import AtlasWidgetOverlay from './AtlasWidgetOverlay';
import YandexFieldMap from './YandexFieldMap';
import {atlasWidgetSource,atlasYandexLink,verifiedYandexWidget} from '../lib/atlasYandex';

const apiKey=(import.meta.env.VITE_YANDEX_MAPS_API_KEY as string|undefined)?.trim()??'';
const widget=verifiedYandexWidget(import.meta.env.VITE_YANDEX_ATLAS_WIDGET_URL??atlasWidgetSource);
const isMuseum=(field:OilField)=>field.production.annual===0;
const markerHtml=(museum:boolean)=>museum
  ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 9h18L12 4 3 9ZM5 19h14M7 10v7m5-7v7m5-7v7"/></svg>'
  : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-12Z"/></svg>';

export default function FieldMap({fields,center,zoom=7}:{fields:OilField[];center?:[number,number];zoom?:number}){
 const [selected,pick]=useState<OilField|null>(null);
 const [failed,markFailed]=useState(false);
 const active=Boolean(apiKey&&!failed);
 const hasConstructor=Boolean(widget&&(widget.includes('constructor')||widget.includes('/frame/')));
 const opener=useRef<HTMLButtonElement|null>(null);
 const details=useCallback((field:OilField,button:HTMLButtonElement)=>{opener.current=button;pick(field)},[]);
 const fail=useCallback(()=>markFailed(true),[]);
 function close(){pick(null);requestAnimationFrame(()=>opener.current?.focus())}
 function group(items:OilField[],museum:boolean){
   if(!items.length)return null;
   return <div className="atlas-index-group"><h4>{museum?<Landmark size={16} aria-hidden="true"/>:<MapPin size={16} aria-hidden="true"/>}{museum?'Музеи':'Месторождения'}</h4>
    <ul>{items.map(field=><li key={field.id}><button type="button" className="atlas-location" onClick={e=>details(field,e.currentTarget)}><span><strong>{field.name}</strong><small>{museum?'Год открытия: '+field.yearDiscovered:field.production.annual+' млн т/год · с '+field.yearDiscovered+' г.'}</small></span><ChevronRight size={17} aria-hidden="true"/></button></li>)}</ul>
   </div>;
 }
 return <><div className="atlas-layout">
   <div className="atlas-map" data-map-provider={active?'yandex-api':'yandex-widget'}>
    {active?<YandexFieldMap apiKey={apiKey} fields={fields} center={center} zoom={zoom} onDetails={details} onFailure={fail} markerHtml={markerHtml}/>:hasConstructor&&widget?<iframe className="atlas-yandex" src={widget} title="Яндекс Карты: месторождения Югры" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen loading="lazy"/>:<AtlasWidgetOverlay fields={fields} zoom={Math.max(zoom,8)} onDetails={details}/>}
   </div>
   <aside className="atlas-index" aria-label="Метки атласа">
    <div className="atlas-index-heading"><h3>Метки атласа</h3><p>Нажмите на метку на карте или выберите объект в списке.</p><a href={atlasYandexLink()} className="atlas-index-external" target="_blank" rel="noopener noreferrer">Югра на Яндекс Картах <ExternalLink size={14} aria-hidden="true"/></a></div>
    {group(fields.filter(field=>!isMuseum(field)),false)}{group(fields.filter(isMuseum),true)}
    <a className="atlas-map-terms" href="https://yandex.ru/legal/maps_api/ru/" target="_blank" rel="noopener noreferrer">Условия использования Яндекс Карт</a>
   </aside>
  </div><FieldDetailsModal isOpen={!!selected} onClose={close} field={selected}/></>;
}
