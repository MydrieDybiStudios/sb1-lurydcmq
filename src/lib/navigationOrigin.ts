import { useLocation } from 'react-router-dom';
type Origin='home'|'cabinet';
const currentKey='edu:last-nav-origin';
const stateKey=(key:string)=>'edu:nav-origin:'+key;
function read(key:string):Origin|undefined {
  try { const value=sessionStorage.getItem(key); return value==='home'||value==='cabinet'?value:undefined; }
  catch { return undefined; }
}
export function chooseOrigin(pathname:string,key:string,state:unknown):Origin {
  if (pathname==='/') return 'home';
  if (pathname==='/cabinet') return 'cabinet';
  const from=state as {headerOrigin?:Origin;fromHome?:boolean}|null;
  if (from?.headerOrigin==='cabinet'||from?.headerOrigin==='home') return from.headerOrigin;
  if (from?.fromHome===true) return 'home';
  return (key==='default'?undefined:read(stateKey(key))) ?? read(currentKey) ?? 'home';
}
export function useNavigationOrigin() {
  const {pathname,key,state} = useLocation();
  return chooseOrigin(pathname,key,state);
}
export function saveNavigationOrigin(key:string, origin:Origin) {
  try {
    sessionStorage.setItem(currentKey,origin);
    if (key!=='default') sessionStorage.setItem(stateKey(key),origin);
  } catch { /* Current route state still works without storage. */ }
}
