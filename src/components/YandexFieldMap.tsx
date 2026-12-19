import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { OilField } from '../types/field';

type LngLat = [longitude: number, latitude: number];
type Location = {center: LngLat; zoom: number; duration?: number} | {bounds: [LngLat,LngLat]};
type MapInstance = { zoom: number; center: LngLat; addChild: (entity: object) => MapInstance; setLocation: (location: Location) => void; destroy: () => void };
type SchemeState = {getLayerState: (id: string, type: 'tile') => {tilesLoaded?: number}|undefined};
type Maps = {
  ready: Promise<void>;
  YMap: new (host: HTMLElement, options: {location: Location; behaviors: string[]; margin: [number,number,number,number]}) => MapInstance;
  YMapDefaultSchemeLayer: {new (): object; defaultProps: {source: string}};
  YMapDefaultFeaturesLayer: new () => object;
  YMapMarker: new (props: {coordinates: LngLat; id: string}, element: HTMLElement) => object;
  YMapListener: new (props: {onStateChanged: (state: SchemeState) => void}) => object;
};

let pending: Promise<Maps> | undefined;
function loadMaps(key: string) {
  if (pending) return pending;
  pending = new Promise<Maps>((resolve, reject) => {
    const mapsWindow = window as Window & {ymaps3?: Maps};
    const script = document.createElement('script');
    const endpoint = new URL('https://api-maps.yandex.ru/v3/');
    endpoint.search = new URLSearchParams({apikey:key,lang:'ru_RU'}).toString();
    script.src = endpoint.href;
    script.async = true;
    script.referrerPolicy = 'strict-origin-when-cross-origin';
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      reject(Error('Yandex Maps script unavailable'));
    };
    const timer = window.setTimeout(fail, 9000);
    script.onerror = fail;
    script.onload = () => {
      const maps = mapsWindow.ymaps3;
      if (!maps?.ready) return fail();
      void Promise.resolve(maps.ready).then(() => { clearTimeout(timer); resolve(maps); }, fail);
    };
    document.head.appendChild(script);
  }).catch(error => {pending = undefined; throw error;});
  return pending;
}

// Repository data is Leaflet-style [latitude, longitude]. JS API 3.0 expects [longitude, latitude].
const lngLat = ([lat, lon]: [number, number]): LngLat => [lon, lat];

export default function YandexFieldMap({apiKey,fields,center,zoom,onDetails,onFailure,markerHtml}: {
  apiKey: string;
  fields: OilField[];
  center?: [number, number];
  zoom: number;
  markerHtml: (museum: boolean) => string;
  onDetails: (field: OilField, button: HTMLButtonElement) => void;
  onFailure: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<MapInstance|null>(null);
  const [ready,setReady] = useState(false);
  useEffect(() => {
    if (!host.current) return;
    const node = host.current;
    let active = true;
    let timeout: number | undefined;
    let instance: MapInstance | undefined;
    const fail = () => { if (active) onFailure(); };
    void loadMaps(apiKey).then(api => {
      if (!active) return;
      const coords = fields.map(field => lngLat(field.coordinates));
      const longitude = coords.map(point => point[0]);
      const latitude = coords.map(point => point[1]);
      const location: Location = !center && coords.length > 1
        ? {bounds: [[Math.min(...longitude), Math.max(...latitude)], [Math.max(...longitude), Math.min(...latitude)]]}
        : {center: lngLat(center ?? fields[0]?.coordinates ?? [61,69]),zoom};
      instance = new api.YMap(node,{location,behaviors:['drag','pinchZoom','dblClick'],margin:[28,28,28,28]});
      map.current = instance;
      timeout = window.setTimeout(fail, 10000);
      const scheme = api.YMapDefaultSchemeLayer;
      instance.addChild(new api.YMapListener({
        onStateChanged: state => {
          if (!active) return;
          const tileStatus = state.getLayerState(scheme.defaultProps.source + ':ground','tile');
          if ((tileStatus?.tilesLoaded ?? 0) > 0) {
            clearTimeout(timeout);
            setReady(true);
          }
        },
      }));
      instance.addChild(new scheme()).addChild(new api.YMapDefaultFeaturesLayer());
      for (const field of fields) {
        const museum = field.production.annual === 0;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'atlas-marker atlas-yandex-marker' + (museum ? ' atlas-marker-museum' : '');
        button.title = field.name;
        button.setAttribute('aria-label', field.name);
        button.innerHTML = markerHtml(museum); // Fixed SVG from source, never from field data.
        button.onclick = () => onDetails(field,button);
        instance.addChild(new api.YMapMarker({id:field.id,coordinates:lngLat(field.coordinates)},button));
      }
    }).catch(fail);
    return () => {
      active = false;
      clearTimeout(timeout);
      map.current = null;
      instance?.destroy();
    };
  },[apiKey,center,fields,markerHtml,onDetails,onFailure,zoom]);

  function adjustZoom(delta: number) {
    const instance = map.current;
    if (instance) instance.setLocation({center:instance.center,zoom:Math.max(2,Math.min(19,instance.zoom + delta)),duration:180});
  }

  return <>
    <div className="atlas-yandex" data-ready={ready} ref={host} aria-label="Яндекс Карта месторождений"/>
    {!ready ? <p className="atlas-provider-loading" role="status">Загружаем Яндекс Карту…</p> :
      <><div className="atlas-yandex-controls" aria-label="Масштаб карты">
        <button type="button" onClick={() => adjustZoom(1)} aria-label="Приблизить"><Plus size={17} aria-hidden="true"/></button>
        <button type="button" onClick={() => adjustZoom(-1)} aria-label="Отдалить"><Minus size={17} aria-hidden="true"/></button>
      </div><a className="atlas-open-yandex" href="https://yandex.ru/maps/?ll=70.4%2C61.5&amp;z=7" target="_blank" rel="noopener noreferrer">Открыть в Яндекс Картах</a></>}
  </>;
}
