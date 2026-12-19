import {useEffect,useId,useMemo,useRef,useState} from 'react';
import {Award,Sparkles,CheckCircle2,Lock,ArrowUpRight,X,Flame,History,Mountain,Drill,Truck,Sprout,FlaskConical,Bot,Database,Boxes,ShieldCheck,TreePine,Wind,ClipboardCheck,Layers,NotebookPen,BarChart3,Droplets,ScanLine,Monitor,Gem,Map as MapIcon,Shovel,Beaker,Zap} from 'lucide-react';
import {Link} from 'react-router-dom';
import {supabase} from '../lib/supabaseClient';
import {iconsMap} from '../lib/achievementIcons';
import {keepModalFocus,useNativeModal} from '../lib/nativeModal';
import './learning-hub.css';
import './achievement-shelf-polish.css';

type Badge={id:number;title:string|null;name:string|null;description:string|null;icon:string|null;course_key:string|null};
type Snapshot={badges:Badge[];earned:number[];xp:number|null};
const empty:Snapshot={badges:[],earned:[],xp:null};

const medalIcons=[Flame,History,Mountain,Drill,Truck,Sprout,FlaskConical,Bot,Database,Boxes,ShieldCheck,TreePine,Wind,ClipboardCheck,Layers,NotebookPen,BarChart3,Droplets,ScanLine,Monitor,Gem,MapIcon,Shovel,Beaker,Zap];

export function AchievementShelf({snapshot,courseIds}:{snapshot:Snapshot;courseIds:readonly number[]}){
  const [open,setOpen]=useState(false);
  const [selected,setSelected]=useState<number|null>(null);
  const returnBadge=useRef<number|null>(null);
  const dialog=useNativeModal(open);
  const titleId=useId();
  const earned=new Set(snapshot.earned);
  const ordered=useMemo(()=>{
    const order=new Map([...courseIds].sort((a,b)=>a-b).map((id,i)=>['course_'+id,i+1]));
    const number=(badge:Badge)=>order.get(badge.course_key??'')??null;
    return snapshot.badges.filter(badge=>!badge.course_key?.startsWith('course_')||number(badge)!==null||snapshot.earned.includes(badge.id)).sort((a,b)=>(number(a)??Infinity)-(number(b)??Infinity)||a.id-b.id)
      .map(badge=>({...badge,number:number(badge)}));
  },[snapshot.badges,snapshot.earned,courseIds]);
  type OrderedBadge=typeof ordered[number];
  const received=ordered.filter(badge=>earned.has(badge.id));
  const current=ordered.find(badge=>badge.id===selected);
  const describe=(badge:Badge)=>badge.title||badge.name||'Достижение';
  const iconFor=(badge:OrderedBadge)=>((badge.number!==null?medalIcons[badge.number-1]:null)??iconsMap[(badge.icon??'').toLowerCase()]??Award);
  function openMedal(id:number){
    returnBadge.current=id;setSelected(id);setOpen(true);
  }
  function openAll(){returnBadge.current=null;setSelected(null);setOpen(true);}
  function close(){setOpen(false);}
  useEffect(()=>{
    if(!open)return;
    const panel=dialog.current?.querySelector('.edu-award-dialog__panel');
    panel?.scrollTo({top:0});
    if(selected!==null)panel?.querySelector<HTMLElement>('[data-award-detail-title]')?.focus({preventScroll:true});
    else if(returnBadge.current!==null)panel?.querySelector<HTMLElement>('[data-medal-id="'+returnBadge.current+'"]')?.focus();
  },[dialog,open,selected]);

  function medal(badge:OrderedBadge){
    const has=earned.has(badge.id), Icon=iconFor(badge);
    return <li key={badge.id} data-earned={has||undefined} className="edu-medal-card">
      <button type="button" onClick={()=>openMedal(badge.id)} data-medal-id={badge.id}>
        <span className="edu-medal-card__mark"><Icon size={31} strokeWidth={1.75} aria-hidden="true"/>{has&&<CheckCircle2 className="edu-medal-card__seal" size={17} aria-hidden="true"/>}</span>
        {badge.number!==null&&<small>Курс №{badge.number}</small>}
        <strong>{describe(badge)}</strong>
        <span className="edu-medal-card__state">{has?<Sparkles size={14} aria-hidden="true"/>:<Lock size={13} aria-hidden="true"/>}{has?'Получено':'Не получено'}</span>
      </button>
    </li>;
  }
  return <div className="edu-award-shelf edu-award-shelf--collection">
    <header className="edu-award-shelf__heading"><div><p>Коллекция наград</p><h3>Полученные достижения</h3></div>
      <span aria-label={'Получено '+received.length+' из '+ordered.length}><strong>{received.length}</strong><small> / {ordered.length}</small></span>
    </header>
    {received.length?<ul className="edu-award-shelf__earned" aria-label="Полученные достижения">
      {received.slice(0,3).map(medal)}
    </ul>:<div className="edu-award-shelf__empty"><Award size={25} strokeWidth={1.6} aria-hidden="true"/><div><strong>Первая награда впереди</strong><p>Заверши курс или выполни условие достижения, и награда появится здесь.</p></div></div>}
    <div className="edu-award-shelf__actions">
      <button type="button" onClick={openAll}>Все достижения <small>{ordered.length}</small></button>
      {snapshot.xp!==null&&<Link to="/profile?tab=xp" state={{headerOrigin:'cabinet'}}>История XP <ArrowUpRight size={15} aria-hidden="true"/></Link>}
    </div>
    <dialog ref={dialog} className="edu-native-layer edu-award-dialog" aria-labelledby={titleId}
      onCancel={e=>{e.preventDefault();if(current)setSelected(null);else close();}} onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();if(current)setSelected(null);else close();}else keepModalFocus(e);}}
      onClick={e=>{if(e.target===e.currentTarget)close()}}>
      <div className="edu-award-dialog__panel">
        <header><div>{current?<button className="edu-award-dialog__back" type="button" onClick={()=>setSelected(null)}>← Все достижения</button>:<><h3 id={titleId}>Все достижения</h3><p>Получено {received.length} из {ordered.length}</p></>}</div>
          <button className="edu-award-dialog__close" type="button" aria-label="Закрыть" onClick={close}><X aria-hidden="true" size={21}/></button></header>
        {current?(()=>{
          const Icon=iconFor(current), has=earned.has(current.id);
          return <article className="edu-medal-detail" data-earned={has||undefined}>
            <div className="edu-medal-card__mark"><Icon size={44} strokeWidth={1.6} aria-hidden="true"/></div>
            {current.number!==null&&<p className="edu-medal-detail__number">Курс №{current.number}</p>}
            <h3 id={titleId} tabIndex={-1} data-award-detail-title>{describe(current)}</h3>
            <p className="edu-medal-detail__state">{has?'Достижение получено':'Пока не получено'}</p>
            {current.description&&<div className="edu-medal-detail__condition"><strong>Условие получения</strong><p>{current.description}</p></div>}
            {current.number!==null&&<Link className="edu-medal-detail__course" to={'/cabinet?course='+(current.course_key??'').slice(7)+'#courses'} onClick={close}>Перейти к курсу <ArrowUpRight size={15} aria-hidden="true"/></Link>}
          </article>;
        })():<ul className="edu-award-dialog__grid">{ordered.map(medal)}</ul>}
      </div>
    </dialog>
  </div>;
}


export default function AchievementsSection({userId,courseIds,paused=false}:{userId:string;courseIds:readonly number[];paused?:boolean}){
  const [state,setState]=useState<{snapshot:Snapshot;loading:boolean;error:boolean}>({snapshot:empty,loading:true,error:false});
  const [version,reload]=useState(0);
  useEffect(()=>{
    if(paused)return;
    const controller=new AbortController(), signal=controller.signal;
    const load=async()=>{
      const [catalog,awards,xp]=await Promise.all([
        supabase.from('achievements').select('id,title,name,description,icon,course_key').order('id').abortSignal(signal),
        supabase.from('user_achievements').select('achievement_id').eq('user_id',userId).abortSignal(signal),
        supabase.rpc('edu_my_xp').abortSignal(signal),
      ]);
      if(signal.aborted)return;
      if(catalog.error||awards.error){setState(prev=>({...prev,loading:false,error:true}));return;}
      setState({snapshot:{badges:catalog.data??[],earned:(awards.data??[]).map(row=>row.achievement_id),
        xp:typeof xp.data?.total_xp==='number'?xp.data.total_xp:null},loading:false,error:false});
    };
    void load().catch(()=>{if(!signal.aborted)setState(prev=>({...prev,loading:false,error:true}));});
    return ()=>controller.abort();
  },[userId,paused,version]);
  if(state.loading)return <p role="status">Загружаем достижения…</p>;
  if(state.error)return <p role="status">Не удалось загрузить достижения. <button className="underline" type="button" onClick={()=>reload(v=>v+1)}>Повторить</button></p>;
  return <AchievementShelf snapshot={state.snapshot} courseIds={courseIds}/>;
}
