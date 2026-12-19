import { useEffect, useState } from 'react';
import { Award, Sparkles, Compass, NotebookPen, ClipboardCheck, Wrench, Gauge, Workflow, ScanLine, Layers, Database, Cog, Drill, Factory, ShieldCheck, Gem } from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { enabled } from '../lib/connected';
import './competition-xp.css';

type XP = {
  total_xp: number; level: number; level_xp: number; next_level_xp: number; xp_to_next: number;
  max_level?:number; rank_title?:string; next_rank_title?:string|null; mastery_stars?:number;
  rank_ladder?:{level:number;title:string;xp:number}[];
  recent?: { source: string; points: number; placement: number | null; earned_at: string }[];
  achievements: { code: string; placement: number; earned_at: string }[];
};
const rankIcons=[Compass,NotebookPen,ClipboardCheck,Wrench,Gauge,Workflow,ScanLine,Layers,Database,Cog,Drill,Factory,ShieldCheck,Gem];
const rankIcon=(level:number)=>rankIcons[level-1]??Compass;
const placeNames: Record<number, string> = {1:'Первое место',2:'Второе место',3:'Третье место'};

const sourceNames: Record<string,string> = {course:'За завершение курса',achievement:'Бонус за достижение курса',defense:'За защиту проекта',contest:'За призовое место в конкурсе'};
const dateFormat = new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',year:'numeric'});

export default function CompetitionXP({refresh = 0, compact = false, showHistory = false, overview = false}:{refresh?: number; compact?: boolean; showHistory?: boolean; overview?: boolean}) {
  const [state,setState] = useState<{data?: XP; failed?: boolean; unavailable?: boolean}>({});
  useEffect(()=>{
    if(!enabled) return;
    const controller = new AbortController();
    supabase.rpc('edu_my_xp').abortSignal(controller.signal).then(({data,error})=>{
      if(controller.signal.aborted) return;
      if(error?.code === 'PGRST202') setState({unavailable:true});
      else if(error || !data || typeof data.total_xp !== 'number') setState({failed:true});
      else setState({data});
    },()=>{if(!controller.signal.aborted)setState({failed:true});});
    return ()=>controller.abort();
  },[refresh]);
  if(!enabled || (!state.data && compact)) return null;
  if(state.unavailable) return showHistory ? <p className="edu-xp-widget edu-xp-widget--profile" role="status">История XP пока недоступна.</p> : null;
  if(state.failed) return <p className="edu-xp-widget" role="status">Не удалось загрузить уровень. Обновите раздел.</p>;
  if(!state.data) return <p className="edu-xp-widget" role="status">Загружаем уровень…</p>;
  const v=state.data;
  const max=Math.max(1,v.next_level_xp);
  const done=Math.max(0,Math.min(max,v.level_xp));
  const mastery=v.max_level===v.level&&typeof v.mastery_stars==='number';
  const xp=new Intl.NumberFormat('ru-RU');
  const featured=showHistory||overview;
  const RankMark=rankIcon(v.level);
  return <section className={'edu-xp-widget'+(compact?' edu-xp-widget--compact':'')+(showHistory?' edu-xp-widget--profile':'')+(overview?' edu-xp-widget--education':'')+(featured?' edu-xp-widget--rank-card':'')} aria-label="Личный прогресс XP">
    <span className="edu-xp-widget__mark">{featured?<><RankMark size={23} strokeWidth={1.8} aria-hidden="true"/><span aria-hidden="true">{String(v.level).padStart(2,'0')}</span></>:<Sparkles size={20} aria-hidden="true"/>}</span>
    <div className="edu-xp-widget__contents">
      <p className="edu-xp-widget__eyebrow">{featured?'Мой прогресс в обучении':'Личный прогресс'}</p>
      <div className="edu-xp-widget__total">
        <strong>{v.rank_title??'Мой уровень'} <small>Уровень {v.level}{v.max_level?' из '+v.max_level:''}</small></strong>
        <span className="edu-xp-widget__balance">{xp.format(v.total_xp)} <small>XP</small></span>
      </div>
      {mastery&&<p className="edu-xp-widget__remaining">Звёзды мастерства: {xp.format(v.mastery_stars??0)}</p>}
      <div className="edu-xp-widget__next">
        <p>{mastery?'Следующая звезда':v.next_rank_title??'Следующий уровень'}</p>
        <span>{xp.format(v.xp_to_next)} XP осталось</span>
      </div>
      <progress aria-label={mastery?'Прогресс до следующей звезды мастерства':'Прогресс до следующего уровня'} value={done} max={max}/>
      {showHistory&&Array.isArray(v.rank_ladder)&&v.rank_ladder.length>0&&<details className="edu-xp-widget__ladder">
        <summary>Все {v.max_level??v.rank_ladder.length} уровней</summary>
        <ol>{v.rank_ladder.map(item=>{
          const ItemMark=rankIcon(item.level);
          return <li key={item.level} aria-current={item.level===v.level?'step':undefined}>
            <span className="edu-xp-widget__ladder-number"><ItemMark size={13} strokeWidth={1.8} aria-hidden="true"/>{String(item.level).padStart(2,'0')}</span>
            <strong>{item.title}</strong><span>{xp.format(item.xp)} XP</span>
          </li>;
        })}</ol>
        <p>После последнего уровня каждые 750 XP дают звезду мастерства.</p>
      </details>}
      {showHistory && <div className="edu-xp-widget__history">
        <h2>История начислений XP</h2>
        {v.recent?.length ? <ul aria-label="История начислений XP">{v.recent.map((item,i)=>
        <li key={item.earned_at+item.source+i}>
          <span>{item.source==='contest' && item.placement ? placeNames[item.placement] : sourceNames[item.source] || 'Награда'}</span>
          <time dateTime={item.earned_at}>{dateFormat.format(new Date(item.earned_at))}</time>
          <strong>+{item.points} XP</strong>
        </li>)}</ul> : <p>Начислений пока нет. XP появятся после подтверждённого завершения курса, защиты проекта или призового места.</p>}
      </div>}
      {overview && <Link className="edu-xp-widget__history-link" to="/profile?tab=xp" state={{headerOrigin:'cabinet'}}>История XP <span aria-hidden="true">↗</span></Link>}
      {!compact && !overview && v.achievements?.length>0 && <ul aria-label="Недавние достижения">{v.achievements.slice(0,4).map((award,i)=>
      <li key={award.earned_at+award.code+i}><Award size={15} aria-hidden="true"/> {placeNames[award.placement] ?? 'Призовое место'}</li>)}</ul>}
    </div>
    {compact && <Link to="/competitions" state={{headerOrigin:'cabinet'}}>Конкурсы <span aria-hidden="true">→</span></Link>}
  </section>;
}
