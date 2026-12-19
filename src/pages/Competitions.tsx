import {OfficePanel,readOfficeInfo,type OfficeInfo} from './ContestOffice';
import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, CheckCircle2, Download, Eye, FolderOpen, Layers, Medal, Plus, Trophy } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { JuryApplication, JuryApplicationQueue } from '../components/JuryApplications';
import ProjectConsent, { type ProjectConsentStatus } from '../components/ProjectConsent';
import { competition, CompetitionError, contestDate, seasonBadge, submissionLabel, validContestId } from '../lib/competition';
type JuryWork = { season: Season; entry: Submission };
import type { Criterion, GalleryProject, OwnedProject, Season, SeasonDetail, Submission } from '../lib/competition';
import { fetchMedia } from '../lib/media';
import { normalize, valid } from '../lib/connected';
import { supabase } from '../lib/supabaseClient';
import './competitions.css';
import './role-cabinets.css';

const rowTitle=(row:{title?:string;project_title?:string})=>row.title || row.project_title || 'Проект';
const stateText=(state:string)=>submissionLabel[state] ?? 'Текущий статус';
const initialRubric: Criterion[] = [{title:'Обоснование и методика',max:40},{title:'Результат и доказательства',max:40},{title:'Ясность материалов',max:20}];
const tabs=[{id:'seasons',title:'Сезоны',icon:Trophy},{id:'gallery',title:'Витрина проектов',icon:Layers},{id:'outcomes',title:'Итоги конкурсов',icon:Medal},{id:'mine',title:'Мои публикации',icon:Eye}] as const;
type Tab = typeof tabs[number]['id'];
type Mode = 'learner'|'admin'|'jury';
type PageData = { seasons: Season[]; gallery: GalleryProject[]; mine: GalleryProject[]; admin: boolean; detail?: SeasonDetail; work?:JuryWork[]; partialWork?:boolean };
type PageState = { token: string; data?: PageData; error?: string; offline?: boolean };
type Run = (operation:string,payload:Record<string,unknown>,success:string)=>Promise<boolean>;
const partArray = <T,>(value: T[] | undefined | null): T[] => Array.isArray(value) ? value : [];

function Tile({children}:{children:ReactNode}){return <article className="edu-contest__tile">{children}</article>;}
function Empty({title,children}:{title:string;children:ReactNode}){
  return <div className="edu-contest__empty"><FolderOpen size={28} aria-hidden="true"/><h3>{title}</h3><p>{children}</p></div>;
}
function scoreLabel(row:{score?:number; total?:number; earned?:number|null; maximum?:number},fallbackMax?:number){
  const earned=row.earned ?? row.score ?? row.total;
  const max=row.maximum ?? fallbackMax;
  return earned==null ? '—' : max!=null ? String(earned)+' / '+max : String(earned);
}

export default function Competitions({mode='learner',embedded=false}:{mode?:Mode;embedded?:boolean}){
  const [search]=useSearchParams();
  const location=useLocation();
  const navigate=useNavigate();
  const setSearch=(params:Record<string,string>)=>navigate({pathname:location.pathname,search:new URLSearchParams(params).toString(),hash:location.hash});
  const seasonParam=search.get('season');
  const seasonId=validContestId(seasonParam)?seasonParam:null;
  const requested=search.get('view');
  const workParam=search.get('work');
  const selectedWork=validContestId(workParam)?workParam:null;
  const onApplicationQueue=mode==='admin'&&requested==='jury-applications';
  const onGalleryQueue=mode==='admin'&&requested==='gallery-review';
  const onAdminQueue=onApplicationQueue||onGalleryQueue;
  const tab:Tab=mode==='learner'&&(requested==='gallery'||requested==='mine'||requested==='outcomes')?requested:'seasons';
  const [rev,revision]=useState(0);
  const [page,setPage]=useState<PageState>();
  const [notice,setNotice]=useState('');
  const [actionError,setActionError]=useState('');
  const [working,setWorking]=useState(false);
  const [creating,setCreating]=useState(false);
  const [filter,setFilter]=useState('');
  const [juryAccess,setJuryAccess]=useState<'checking'|'apply'|'jury'>('checking');
  useEffect(()=>{
    if(mode!=='learner')return;
    const controller=new AbortController();
    supabase.rpc('edu_contest_role').abortSignal(AbortSignal.any([controller.signal,AbortSignal.timeout(8000)])).then(({data,error})=>{
      if(!controller.signal.aborted)setJuryAccess(!error&&data?.jury===true?'jury':'apply');
    },()=>{if(!controller.signal.aborted)setJuryAccess('apply');});
    return()=>controller.abort();
  },[mode]);
  const token=[mode,tab,seasonId,rev,requested].join(':');
  useEffect(()=>{
    let live=true;
    async function load(){
      if(onAdminQueue){setPage({token,data:{seasons:[],gallery:[],mine:[],admin:true}});return;}
      try {
        const role=supabase.rpc('is_admin').abortSignal(AbortSignal.timeout(12000))
          .then(x=>x.data===true,()=>false);
        const [raw,admin]=await Promise.all([
          tab==='gallery' ? competition<GalleryProject[]>('gallery_list') :
          tab==='mine' ? competition<GalleryProject[]>('gallery_mine') :
          seasonId ? competition<SeasonDetail>('detail',{season_id:seasonId}) : competition<Season[]>(mode==='jury'?'jury_list':'list'),role,
        ]);
        if(!live)return;
        const next:PageData={seasons:[],gallery:[],mine:[],admin};
        if(tab==='gallery')next.gallery=partArray(raw as GalleryProject[]);
        else if(tab==='mine')next.mine=partArray(raw as GalleryProject[]);
        else if(seasonId)next.detail=raw as SeasonDetail;
        else next.seasons=partArray(raw as Season[]);
        if(mode==='jury'&&!seasonId){
          next.work=[];
          for(let offset=0;offset<next.seasons.length;offset+=6){
            const run=await Promise.allSettled(next.seasons.slice(offset,offset+6).map(async season=>{
              const seasonDetail=await competition<SeasonDetail>('detail',{season_id:season.id});
              return partArray(seasonDetail?.review_queue).filter(entry=>entry.assigned_to_me===true).map(entry=>({season,entry}));
            }));
            if(!live)return;
            for(const result of run){if(result.status==='fulfilled')next.work.push(...result.value);else next.partialWork=true;}
          }
        }
        if(seasonId&&!next.detail?.season)throw Error('Сезон не найден или недоступен.');
        setPage({token,data:next});
      }catch(err){
        if(!live)return;
        setPage({token,error:err instanceof Error?err.message:'Не удалось загрузить раздел.',offline:err instanceof CompetitionError&&err.kind==='offline'});
      }
    }
    void load();return()=>{live=false;};
  },[mode,tab,seasonId,token,onAdminQueue]);
  const run:Run=async (operation,payload,done)=>{
    if(working)return false;
    setWorking(true);setNotice('');setActionError('');
    try{await competition(operation,payload);setNotice(done);revision(v=>v+1);return true;}
    catch(err){setActionError(err instanceof Error?err.message:'Запрос не выполнен.');return false;}
    finally{setWorking(false);}
  };
  const jump=(next:Tab)=>{
    setNotice('');setActionError('');setFilter('');setCreating(false);
    setSearch(next==='seasons'?{}:{view:next});
  };
  const select=(id:string,work?:string)=>{setNotice('');setActionError('');setSearch(tab==='outcomes'?{view:'outcomes',season:id}:work?{season:id,work}:{season:id});};
  const ready=page?.token===token?page:undefined;
  const data=ready?.data;
  const browseSeasons=mode==='learner'&&tab==='outcomes'?data?.seasons.filter(s=>s.state==='published'):data?.seasons;
  const effectiveAdmin=mode==='admin'&&data?.admin===true;
  const heading=mode==='admin'?'Конкурсы и заявки':mode==='jury'?'Кабинет жюри':tab==='gallery'?'Витрина проектов':tab==='outcomes'?'Итоги конкурсов':tab==='mine'?'Мои публикации':null;
  const gallery=partArray(data?.gallery).filter(v=>[v.title,v.summary,v.author_handle].some(t=>t?.toLocaleLowerCase('ru').includes(filter.trim().toLocaleLowerCase('ru'))));
  return <div className={'edu-contest edu-contest--'+mode+(embedded?' edu-contest--embedded':'')}>
    {mode==='learner'?<header className="edu-contest__hero">
      <div className="edu-contest__wrap edu-contest__hero-grid">
        <div>
          <Link className="edu-contest__back" to="/projects"><ArrowLeft size={16} aria-hidden="true"/> Мои проекты</Link>
          <p className="edu-contest__kicker">Югра.нефть · проектная работа</p>
          <h1>{heading??<>Конкурсы<br className="edu-contest__desktop"/> и проекты</>}</h1>
          <p className="edu-contest__lead">{tab==='gallery'?'Работы, которыми команды решили поделиться после защиты.':tab==='outcomes'?'Официальные результаты завершившихся сезонов.':tab==='mine'?'Подготовьте карточку работы и соберите согласия команды перед публикацией.':'Подайте свою работу на конкурс и получите оценку жюри по материалам проекта.'}</p>
        </div>
        {tab==='seasons'&&<aside className="edu-contest__hero-card" aria-label="Как устроен конкурс">
          <span className="edu-contest__icon"><Trophy size={25} aria-hidden="true"/></span>
          <ol><li>Выберите сезон и подайте проект</li><li>Получите оценку по материалам</li><li>Посмотрите итоги и достижения</li></ol>
        </aside>}
      </div>
    </header>:mode==='jury'?<header className="jury-cabinet-intro"><div className="edu-contest__wrap"><p className="edu-contest__kicker"><Medal size={17} aria-hidden="true"/> Экспертная оценка</p><h1>Кабинет жюри</h1><p>Здесь только назначенные вам сезоны и работы. Оцените материалы по критериям или верните заявку с рекомендациями.</p>{!embedded&&<Link className="edu-contest__back" to="/competitions"><ArrowLeft size={16} aria-hidden="true"/> Все конкурсы</Link>}</div></header>:<header className="edu-contest__workspace-heading"><p className="edu-contest__kicker">Проектная площадка</p><h1>{heading}</h1><p>{mode==='admin'?'Создавайте сезоны, назначайте жюри и публикуйте результаты.':'Просматривайте назначенные вам работы и отправляйте решения по материалам.'}</p><Link className="edu-contest__text-action" to="/competitions">Страница конкурсов <ArrowRight size={16} aria-hidden="true"/></Link></header>}
    <div className="edu-contest__wrap edu-contest__body" role="region" aria-label={heading??'Конкурсы и проекты'}>
      {mode==='learner'&&<nav className="edu-contest__tabs" aria-label="Разделы конкурсной платформы">
        {tabs.map(({id,title,icon:Icon})=><button type="button" key={id} aria-current={id===tab?'page':undefined} onClick={()=>jump(id)}><Icon size={17} aria-hidden="true"/>{title}</button>)}
        {juryAccess==='apply'&&<Link className="edu-contest__secondary" to="/jury-application"><Medal size={17} aria-hidden="true"/> Подать заявку в жюри</Link>}
      </nav>}
      {mode==='admin'&&<nav className="edu-contest__tabs" aria-label="Разделы управления конкурсами">
        <Link className={'edu-contest__secondary'+(!onAdminQueue?' edu-contest__active':'')} aria-current={!onAdminQueue?'page':undefined} to="/admin/competitions">Сезоны и заявки</Link>
        <Link className={'edu-contest__secondary'+(onApplicationQueue?' edu-contest__active':'')} aria-current={onApplicationQueue?'page':undefined} to="/admin/competitions?view=jury-applications">Заявки в жюри</Link>
        <Link className={'edu-contest__secondary'+(onGalleryQueue?' edu-contest__active':'')} aria-current={onGalleryQueue?'page':undefined} to="/admin/competitions?view=gallery-review">Витрина проектов</Link>
      </nav>}
      <div className={'edu-contest__grid'+(mode!=='learner'?' edu-contest__grid--wide':'')}>
        <section className="edu-contest__section" aria-label={heading??'Конкурсные сезоны'}>
          {notice && <p className="edu-contest__note" role="status"><CheckCircle2 size={18} aria-hidden="true"/>{notice}</p>}
          {actionError && <p className="edu-contest__error" role="alert">{actionError}</p>}
          {!ready && <p className="edu-contest__empty" role="status">Загружаем раздел…</p>}
          {ready?.error && <div className="edu-contest__empty" role="alert"><h2>Раздел недоступен</h2><p>{ready.error}</p>
            {!ready.offline&&<button className="edu-contest__secondary" type="button" onClick={()=>revision(v=>v+1)}>Повторить</button>}
          </div>}
          {onApplicationQueue&&<JuryApplicationQueue/>}
          {onGalleryQueue&&<AdminGalleryQueue/>}
          {data&&mode==='jury'&&!seasonId&&<JuryDashboard work={data.work??[]} partial={data.partialWork===true} choose={select} refresh={()=>revision(v=>v+1)}/>}
          {data&&!onAdminQueue&&mode!=='jury'&&(tab==='seasons'||tab==='outcomes')&&!seasonId&&<>
            <div className="edu-contest__section-head"><div><p className="edu-contest__kicker">Соревнования</p><h2>{tab==='outcomes'?'Опубликованные итоги':'Конкурсные сезоны'}</h2></div>
              {effectiveAdmin&&<button className="edu-contest__primary" type="button" aria-expanded={creating} onClick={()=>setCreating(v=>!v)}><Plus size={17} aria-hidden="true"/>{creating?'Скрыть форму':'Новый сезон'}</button>}
            </div>
            {effectiveAdmin&&creating&&<SeasonForm run={run} busy={working} done={()=>setCreating(false)}/>}
            {!browseSeasons?.length?<Empty title={tab==='outcomes'?'Пока нет опубликованных итогов':'Пока нет сезонов'}>{tab==='outcomes'?'Здесь появятся занятые места. Названия работ, баллы и комментарии остаются в личных заявках.':'Когда администратор создаст конкурс, здесь появятся сроки и критерии.'}</Empty>:
            <ul className="edu-contest__stack">{browseSeasons.map(season=><li key={season.id}><Tile>
              <div className="edu-contest__row"><span className="edu-contest__status">{seasonBadge(season)}</span><CalendarDays size={19} aria-hidden="true"/></div>
              <h3>{season.title}</h3><p>{season.description}</p><p className="edu-contest__muted">Приём до {contestDate(season.closes_at)} по вашему времени</p>
              <button className="edu-contest__text-action" type="button" onClick={()=>select(season.id)}>{tab==='outcomes'?'Посмотреть итоги':'Открыть сезон'} <ArrowRight size={16} aria-hidden="true"/></button>
            </Tile></li>)}</ul>}
          </>}
          {data?.detail && (tab==='seasons'||tab==='outcomes')&&<SeasonPanel key={seasonId} detail={data.detail} mode={mode} admin={effectiveAdmin} selectedWork={selectedWork} clearWork={()=>{if(seasonId)select(seasonId);}} outcomes={tab==='outcomes'} back={()=>jump(tab==='outcomes'?'outcomes':'seasons')} run={run} busy={working}/>}
          {mode==='jury'&&!seasonId&&(browseSeasons?.length?<details className="jury-cabinet-access"><summary>Статус допуска в жюри</summary><JuryApplication/></details>:<JuryApplication/>)}
          {data&&tab==='gallery'&&<>
            <div className="edu-contest__section-head"><div><p className="edu-contest__kicker">Опыт участников</p><h2>Витрина проектов</h2></div></div>
            <p className="edu-contest__muted">Здесь только проекты, получившие итоговую конкурсную оценку. Команда решает, открывать ли карточку с названием, описанием и баллом. Вложения и контакты остаются закрытыми.</p>
            {data.gallery.length>0&&<label className="edu-contest__field">Поиск по витрине<input type="search" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Название, описание или автор"/></label>}
            {!gallery.length?<Empty title={filter?'Ничего не найдено':'Витрина пока пуста'}>{filter?'Попробуйте другой запрос.':'Работа появится здесь, когда её автор решит поделиться итогом защиты.'}</Empty>:
            <ul className="edu-contest__stack">{gallery.map(project=><li key={project.project_id}><Tile>
              <span className="edu-contest__status"><Medal size={15} aria-hidden="true"/> Защищён · {scoreLabel(project)}</span>
              <h3>{project.title}</h3><p>{project.summary}</p>
              {project.author_handle&&valid(normalize(project.author_handle))&&<Link className="edu-contest__text-action" to={'/people/'+encodeURIComponent(normalize(project.author_handle))}>Профиль автора и запрос связи <ArrowRight size={16} aria-hidden="true"/></Link>}
            </Tile></li>)}</ul>}
          </>}
          {data&&tab==='mine'&&<>
            <div className="edu-contest__section-head"><div><p className="edu-contest__kicker">Ваши работы</p><h2>Мои публикации</h2></div></div>
            <p className="edu-contest__muted">Публикация добровольная и требует согласия команды. Другие вошедшие участники увидят название, краткое описание и итоговый балл, но не вложения или контактные данные.</p>
            {!data.mine.length?<Empty title="Нет проектов с итоговой оценкой">Проект появится здесь после выставления итоговых баллов жюри.</Empty>:
            <ul className="edu-contest__stack">{data.mine.map(project=><li key={project.project_id}><PublicationForm project={project} run={run} busy={working}/></li>)}</ul>}
          </>}
        </section>
        {mode==='learner'&&<aside className="edu-contest__aside">
          <div className="edu-contest__aside-card"><span className="edu-contest__icon"><Medal size={20} aria-hidden="true"/></span><h2>Оценка по материалам</h2><p>После допуска дата и формат защиты появятся в заявке. Рецензент изучает заявку, ставит баллы по критериям или возвращает её на доработку.</p></div>
        </aside>}
      </div>
    </div>
  </div>;
}

type AdminGalleryItem={project_id:string;title:string;season_id:string;season_title:string;entry_state:string;checked_at?:string|null;team_ready:boolean;defense_graded:boolean;publication_enabled?:boolean;published:boolean};

function AdminGalleryQueue(){
  const [rows,setRows]=useState<AdminGalleryItem[]>();
  const [error,setError]=useState('');
  const [revision,refresh]=useState(0);
  const [publishing,setPublishing]=useState<string|null>(null);
  const [notice,setNotice]=useState('');
  async function publish(project:string){
    if(publishing)return;setPublishing(project);setNotice('');
    try{
      const {data,error}=await supabase.rpc('edu_admin_publish_contest_gallery',{pid:project}).abortSignal(AbortSignal.timeout(10000));
      if(error||data!==true)throw Error('publish failed');
      setNotice('Карточка опубликована.');refresh(value=>value+1);
    }catch{setNotice('Публикация не прошла. Проверьте итоговый балл и согласие команды.');}
    finally{setPublishing(null);}
  }
  useEffect(()=>{
    const sync=()=>{if(document.visibilityState==='visible')refresh(value=>value+1);};
    const timer=window.setInterval(sync,10000);
    window.addEventListener('focus',sync);
    return()=>{window.clearInterval(timer);window.removeEventListener('focus',sync);};
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    setError('');
    supabase.rpc('edu_admin_contest_gallery_queue').abortSignal(AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])).then(({data,error})=>{
      if(controller.signal.aborted)return;
      if(error){setRows(undefined);setError('Не удалось загрузить очередь витрины.');}
      else setRows(Array.isArray(data)?data:[]);
    },()=>{if(!controller.signal.aborted)setError('Не удалось загрузить очередь витрины.');});
    return()=>controller.abort();
  },[revision]);
  return <section className="edu-contest__subsection" aria-labelledby="admin-gallery-title">
    <div className="edu-contest__section-head"><div><p className="edu-contest__kicker">Очередь на витрину</p><h2 id="admin-gallery-title">Витрина проектов</h2></div>
      <button type="button" className="edu-contest__secondary" onClick={()=>refresh(n=>n+1)}>Обновить</button></div>
    <p>Здесь проекты, авторы которых согласились на витрину. Выложить карточку можно после итоговых баллов жюри и необходимых подтверждений команды.</p>
    {notice&&<p role="status">{notice}</p>}
    {error?<p role="alert">{error}</p>:!rows?<p role="status">Загружаем проекты…</p>:!rows.length
      ?<Empty title="Нет запросов на витрину">Здесь появятся конкурсные проекты с отметкой автора.</Empty>
      :<ul className="edu-contest__stack">{rows.map(row=><li key={row.project_id}><Tile>
        <div className="edu-contest__row"><h3>{row.title}</h3><span className="edu-contest__status">{row.published?'На витрине':row.defense_graded&&row.team_ready?'Готов к публикации':'На проверке'}</span></div>
        <p>{row.season_title} · {stateText(row.entry_state)}</p>
        <p><strong>Отметка автора подтверждена.</strong></p>
        <p className="edu-contest__muted">{!row.defense_graded?'Ждём итоговые баллы жюри.':row.team_ready?'Подтверждения команды получены.':row.publication_enabled===false?'Публикация в этой базе ещё не включена.':'Для публикации нужны остальные подтверждения команды.'}</p>
        {!row.published&&row.defense_graded&&row.team_ready&&<button className="edu-contest__primary" type="button" disabled={Boolean(publishing)} onClick={()=>void publish(row.project_id)}>{publishing===row.project_id?'Публикуем…':'Опубликовать на витрине'}</button>}
        <Link className="edu-contest__text-action" to={'/admin/competitions?season='+row.season_id}>Открыть конкурс <ArrowRight size={16} aria-hidden="true"/></Link>
      </Tile></li>)}</ul>}
  </section>;
}

function SeasonForm({run,busy,done}:{run:Run;busy:boolean;done:()=>void}){
  const [criteria,setCriteria]=useState(initialRubric);
  const [error,setError]=useState('');
  async function create(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setError('');
    const form=new FormData(e.currentTarget);
    const text=(key:string)=>String(form.get(key)??'').trim();
    const opens=new Date(text('opens'));const closes=new Date(text('closes'));
    if(!Number.isFinite(opens.getTime())||!Number.isFinite(closes.getTime())||opens>=closes){setError('Окончание приёма должно быть позже начала.');return;}
    if(criteria.some(c=>c.title.trim().length<2||!Number.isSafeInteger(c.max)||c.max<1||c.max>100)){
      setError('Заполните названия и укажите от 1 до 100 баллов за каждый критерий.');return;
    }
    if(await run('season_create',{title:text('title'),description:text('description'),opens_at:opens.toISOString(),closes_at:closes.toISOString(),rubric:criteria.map(c=>({title:c.title.trim(),max:c.max}))},'Сезон создан.'))done();
  }
  return <Tile><h3>Новый сезон</h3><p>Укажите время приёма по вашим местным часам и критерии оценки.</p>
    <form onSubmit={e=>void create(e)} className="edu-contest__form">
      {error&&<p className="edu-contest__error" role="alert">{error}</p>}
      <label>Название<input name="title" required minLength={2} maxLength={100}/></label>
      <label>Описание<textarea name="description" rows={3} required minLength={10} maxLength={1000}/></label>
      <div className="edu-contest__form-pair">
        <label>Начало приёма<input name="opens" type="datetime-local" required/></label>
        <label>Окончание приёма<input name="closes" type="datetime-local" required/></label>
      </div>
      <fieldset><legend>Критерии оценки</legend>{criteria.map((c,i)=><div className="edu-contest__form-pair" key={i}>
        <label>Критерий {i+1}<input required minLength={2} maxLength={100} value={c.title} onChange={e=>setCriteria(rows=>rows.map((r,j)=>i===j?{...r,title:e.target.value}:r))}/></label>
        <label>Максимум {i+1}<input type="number" min={1} max={100} required value={c.max||''} onChange={e=>setCriteria(rows=>rows.map((r,j)=>i===j?{...r,max:Number(e.target.value)}:r))}/></label>
      </div>)}
      <div className="edu-contest__actions">
        <button className="edu-contest__secondary" type="button" disabled={criteria.length>=8} onClick={()=>setCriteria(r=>[...r,{title:'',max:10}])}>Добавить критерий</button>
        <button className="edu-contest__secondary" type="button" disabled={criteria.length<=1} onClick={()=>setCriteria(r=>r.slice(0,-1))}>Удалить последний</button>
      </div></fieldset>
      <button className="edu-contest__primary" disabled={busy} type="submit">Создать сезон</button>
    </form></Tile>;
}

function SeasonPanel({detail,mode,admin,outcomes,back,run,busy,selectedWork,clearWork}:{detail:SeasonDetail;mode:Mode;admin:boolean;outcomes:boolean;back:()=>void;run:Run;busy:boolean;selectedWork:string|null;clearWork:()=>void}){
  const {season}=detail;
  const results=partArray(detail.results);
  const entries=partArray(detail.my_submissions);
  const queue=partArray(detail.review_queue);
  const rubric=partArray(season.rubric);
  const max=rubric.reduce((n,c)=>n+c.max,0);
  const current=seasonBadge(season);
  const [publishConfirmation,setPublishConfirmation]=useState(false);
  const ownedProjects=partArray(detail.projects);
  const manage=mode==='admin'&&admin&&(detail.can_manage!==false);
  const assigned=queue.filter(row=>row.assigned_to_me===true&&(!selectedWork||row.id===selectedWork));
  return <>
    <button className="edu-contest__text-action" type="button" onClick={back}><ArrowLeft size={16} aria-hidden="true"/> {outcomes?'Все опубликованные итоги':'Все сезоны'}</button>
    <div className="edu-contest__section-head"><div><span className="edu-contest__status">{current}</span><h2>{season.title}</h2></div></div>
    <Tile>
      <p>{season.description}</p>
      <p className="edu-contest__muted">Приём: {contestDate(season.opens_at)} — {contestDate(season.closes_at)} по вашему времени.</p>
      <h3>За что начисляются баллы</h3>
      <ul className="edu-contest__rubric">{rubric.map((c,i)=><li key={i}><span>{c.title}</span><strong>{c.max}</strong></li>)}</ul>
    </Tile>
    {mode==='learner'&&!outcomes&&current==='Приём работ'&&<SubmissionForm season={season} projects={detail.projects} entries={entries} run={run} busy={busy}/>}
    {mode==='learner'&&!outcomes&&entries.length>0&&<section className="edu-contest__subsection">
      <h3>Мои заявки</h3><ul className="edu-contest__stack">{entries.map(row=><li key={row.id}><Tile>
        <div className="edu-contest__row"><h4>{rowTitle(row)}</h4><span className="edu-contest__status">{stateText(row.state)}</span></div>
        <OfficePanel row={row} mode="author"/><p>{row.summary}</p>{row.comment&&<p><strong>Комментарий рецензента:</strong> {row.comment}</p>}
        {row.state==='submitted'&&season.state!=='published'&&ownedProjects.some(p=>p.project_id===row.project_id)&&
          <AuthorActions key={row.revision} row={row} project={ownedProjects.find(p=>p.project_id===row.project_id)!} run={run} busy={busy}/>}
        {(row.earned!=null||row.score!=null||row.total!=null)&&<p><strong>Баллы:</strong> {scoreLabel(row,max)}</p>}
        {season.state==='published'&&row.place!=null&&<p><strong>Ваше место:</strong> {row.place}</p>}
      </Tile></li>)}</ul>
    </section>}
    {manage&&season.state!=='published'&&<section className="edu-contest__subsection">
      <h3>Жюри и распределение</h3>
      <JuryManagement detail={detail} run={run} busy={busy}/>
      <h3>Статусы заявок</h3><p className="edu-contest__muted">Цели, контакты и материалы не показываются в управлении сезоном. Работы открываются назначенным членам жюри только в их кабинете.</p>
      {!queue.length?<Empty title="Заявок ещё нет">Работы появятся здесь после подачи.</Empty>:
        <ul className="edu-contest__stack">{queue.map(row=><li key={row.id}><Tile>
          <div className="edu-contest__row"><h4>{rowTitle(row)}</h4><span className="edu-contest__status">{stateText(row.state)}</span></div>
          <OfficePanel row={row} mode="admin"/><p>{row.assignment_state==='assigned'?'Назначен рецензент':row.assignment_state==='historical'?'В очереди рассмотрения ранее':'Ожидает распределения'}</p>

        </Tile></li>)}</ul>}
      {current==='На оценке'&&<Tile><h4>Публикация итогов</h4><p>Проверьте, что все заявки рассмотрены. После публикации участники увидят места, а победителям начислятся награды.</p>
        <label className="edu-contest__check"><input type="checkbox" checked={publishConfirmation} onChange={e=>setPublishConfirmation(e.target.checked)}/> Я проверил заявки и готов опубликовать итоги</label>
        <button className="edu-contest__primary" type="button" disabled={busy||!publishConfirmation} onClick={()=>void run('publish',{season_id:season.id},'Итоги опубликованы.')}>Опубликовать итоги</button>
      </Tile>}
    </section>}
    {mode==='jury'&&<section className="edu-contest__subsection">
      <h3>{selectedWork?'Назначенная работа':'Мои назначенные заявки'}</h3>
      {selectedWork&&<button type="button" className="edu-contest__secondary" onClick={clearWork}>Все работы сезона</button>}
      {!assigned.length?<Empty title="Назначенных работ пока нет">Здесь появятся только заявки, назначенные вам лично. Другие материалы недоступны.</Empty>:
        <ul className="edu-contest__stack">{assigned.map(row=><li key={row.id}><ReviewForm row={row} rubric={rubric} seasonId={season.id} run={run} busy={busy}/></li>)}</ul>}
    </section>}
    {mode!=='jury'&&season.state==='published'&&<section className="edu-contest__subsection">
      <h3>Итоги сезона</h3>
      {!results.length?<Empty title="Нет оценённых проектов">В этом сезоне ни одна работа не вошла в итоговую таблицу.</Empty>:
      <ol className="edu-contest__results">{results.map((row,i)=><li key={row.submission_id??row.project_id??i}>
        <span className="edu-contest__rank" aria-label={'Место '+(row.rank??row.place??row.placement??i+1)}>{row.rank??row.place??row.placement??i+1}</span><span>Участник конкурса</span>
      </li>)}</ol>}
    </section>}
  </>;
}

function PublicationForm({project,run,busy}:{project:GalleryProject;run:Run;busy:boolean}){
  const [consent,setConsent]=useState<ProjectConsentStatus|null>(null);
  async function publish(){
    if(!consent?.ready||!consent.summary)return;
    await run('gallery_publish',{project_id:project.project_id,summary:consent.summary},'Проект появился на витрине.');
  }
  return <Tile>
    <div className="edu-contest__row"><h3>{project.title}</h3><span className="edu-contest__status">{project.published?'На витрине':'Не опубликован'}</span></div>
    <p className="edu-contest__muted">Баллы защиты: {scoreLabel(project)}</p>
    <ProjectConsent purpose="publication" projectId={project.project_id} onStatus={setConsent} fallbackSummary={project.summary||''}/>
    {project.published?<>
      <p>{project.summary}</p>
      <button className="edu-contest__secondary" type="button" disabled={busy} onClick={()=>void run('gallery_unpublish',{project_id:project.project_id},'Проект скрыт с витрины.')}>Скрыть с витрины</button>
    </>:<button className="edu-contest__primary" type="button" disabled={busy||!consent?.ready||!consent.summary}
      onClick={()=>void publish()}>Опубликовать на витрине</button>}
  </Tile>;
}

function safeContact(value?:string|null){
  return !!value && /^https:\/\/(?:t\.me|vk\.com)\/[A-Za-z0-9_][A-Za-z0-9_.]{2,63}$/i.test(value);
}

function SubmissionForm({season,projects,entries,run,busy}:{season:Season;projects?:OwnedProject[];entries:Submission[];run:Run;busy:boolean}){
  const all=partArray(projects);
  const maySubmit=all.filter(p=>!entries.some(e=>e.project_id===p.project_id&&e.state!=='revision'));
  const [selected,setSelected]=useState('');
  const [materials,setMaterials]=useState<string[]>([]);
  const [submitError,setSubmitError]=useState('');
  const [rulesAccepted,setRulesAccepted]=useState(false);
  const project=maySubmit.find(p=>p.project_id===selected);
  const previous=entries.find(e=>e.project_id===selected&&e.state==='revision');
  const choose=(id:string)=>{
    setSelected(id);setSubmitError('');setRulesAccepted(false);
    setMaterials(entries.find(r=>r.project_id===id&&r.state==='revision')?.materials?.map(m=>m.id)??[]);
  };
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setSubmitError('');if(!project)return;
    const form=new FormData(e.currentTarget);
    const goal=String(form.get('goal')??'').trim();
    const contact=String(form.get('contact_url')??'').trim();
    if(!rulesAccepted){setSubmitError('Подтвердите условия конкурса.');return;}
    if(contact&&!safeContact(contact)){setSubmitError('Укажите ссылку на профиль вида https://t.me/username или https://vk.com/username, без параметров.');return;}
    const currentMaterials=new Set(partArray(project.materials).map(m=>m.id));
    if(await run('submit',{season_id:season.id,project_id:project.project_id,goal,contact_url:contact||undefined,material_ids:materials.filter(id=>currentMaterials.has(id)),rules_accepted:rulesAccepted,rules_version:'edu-contest-2026-12-v1'},'Заявка передана на рассмотрение.'))choose('');
  }
  return <Tile><h3>Подать проект</h3>
    {maySubmit.length?<form className="edu-contest__form" onSubmit={e=>void submit(e)}>
      <label>Мой проект<select required value={selected} onChange={e=>choose(e.target.value)}>
        <option value="">Выберите проект</option>{maySubmit.map(p=><option key={p.project_id} value={p.project_id}>{p.title}</option>)}
      </select></label>
      {project&&<>
        {previous?.comment&&<p className="edu-contest__muted">Что нужно доработать: {previous.comment}</p>}
        <label>Цель проекта<textarea key={selected+'goal'} name="goal" required minLength={10} maxLength={600} rows={4} defaultValue={previous?.goal||previous?.summary||''} placeholder="Что вы хотели проверить или создать и что получилось?"/></label>
        <label>Ссылка для связи (необязательно)<input key={selected+'contact'} name="contact_url" type="url" maxLength={120} placeholder="https://t.me/username" defaultValue={previous?.contact_url||''}/></label>
        <p className="edu-contest__muted">Допускается профиль Telegram или ВКонтакте. Ссылку увидит только подавший заявку и независимый рецензент. Телефон не нужен.</p>
        {submitError&&<p className="edu-contest__error" role="alert">{submitError}</p>}
        <fieldset><legend>Материалы для оценки</legend>
          {partArray(project.materials).length?partArray(project.materials).map(item=><label key={item.id} className="edu-contest__check">
            <input type="checkbox" checked={materials.includes(item.id)} disabled={!materials.includes(item.id)&&materials.length>=20}
              onChange={e=>setMaterials(current=>e.target.checked?[...current,item.id]:current.filter(id=>id!==item.id))}/>
            {item.name || item.file_name || 'Материал проекта'}
          </label>):<p className="edu-contest__muted">У проекта нет вложений для оценки.</p>}
          <Link className="edu-contest__text-action" to={'/projects/'+project.project_id+'?tab=files'}>Открыть материалы проекта <ArrowRight size={16} aria-hidden="true"/></Link>
        </fieldset>
        <div className="contest-rules-consent">
          <label className="edu-contest__check" aria-describedby="contest-rules-summary">
            <input type="checkbox" required checked={rulesAccepted} onChange={event=>setRulesAccepted(event.target.checked)}/>
            <span>Согласен с условиями конкурса</span>
          </label>
          <p id="contest-rules-summary">Жюри оценит проект по критериям конкурса. Подача заявки не публикует проект и его материалы.</p>
        </div>
        <ProjectConsent key={project.project_id} purpose="publication" projectId={project.project_id} fallbackSummary={previous?.goal??''}/>
        <button className="edu-contest__primary" type="submit" disabled={busy||!rulesAccepted}>{previous?'Отправить повторно':'Отправить заявку'}</button>
      </>}
    </form>:<p>Подходящих проектов нет. Подать работу может руководитель проекта. <Link to="/projects">Открыть мои проекты</Link></p>}
  </Tile>;
}

function AuthorActions({row,project,run,busy}:{row:Submission;project:OwnedProject;run:Run;busy:boolean}){
  const [mode,setMode]=useState<'closed'|'edit'|'withdraw'>('closed');
  const [chosen,setChosen]=useState(()=>partArray(row.materials).map(m=>m.id));
  const [error,setError]=useState('');
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setError('');
    const form=new FormData(event.currentTarget);
    const goal=String(form.get('goal')??'').trim();
    const contact=String(form.get('contact_url')??'').trim();
    if(goal.length<10||goal.length>600){setError('Укажите цель проекта: от 10 до 600 символов.');return;}
    if(contact&&!safeContact(contact)){setError('Укажите ссылку на профиль в Telegram или ВКонтакте.');return;}
    const allowed=new Set(partArray(project.materials).map(m=>m.id));
    if(await run('author_edit',{submission_id:row.id,expected_revision:row.revision,goal,contact_url:contact,material_ids:chosen.filter(id=>allowed.has(id))},'Изменения сохранены.'))setMode('closed');
  }
  if(mode==='closed')return <div className="edu-contest__actions">
    <button type="button" className="edu-contest__secondary" disabled={busy} onClick={()=>setMode('edit')}>Изменить заявку</button>
    <button type="button" className="edu-contest__secondary" disabled={busy} onClick={()=>setMode('withdraw')}>Отозвать заявку</button>
  </div>;
  if(mode==='withdraw')return <div className="edu-contest__actions">
    <p>Отозвать заявку? Сам проект и его файлы останутся у вас.</p>
    <button type="button" className="edu-contest__primary" disabled={busy} onClick={()=>void run('author_withdraw',{submission_id:row.id,expected_revision:row.revision},'Заявка отозвана.')}>Да, отозвать</button>
    <button type="button" className="edu-contest__secondary" disabled={busy} onClick={()=>setMode('closed')}>Отмена</button>
  </div>;
  return <form className="edu-contest__form" onSubmit={event=>void save(event)}>
    <label>Цель проекта<textarea name="goal" rows={4} required minLength={10} maxLength={600} defaultValue={row.goal||row.summary}/></label>
    <label>Ссылка для связи<input name="contact_url" type="url" maxLength={100} defaultValue={row.contact_url??''}/></label>
    {partArray(project.materials).length>0&&<fieldset><legend>Материалы для оценки</legend>
      {partArray(project.materials).map(m=><label key={m.id} className="edu-contest__check">
        <input type="checkbox" checked={chosen.includes(m.id)} disabled={!chosen.includes(m.id)&&chosen.length>=20}
          onChange={event=>{const checked=event.target.checked;setChosen(current=>checked?[...current,m.id]:current.filter(id=>id!==m.id));}}/>
        {m.name||m.file_name||'Материал проекта'}
      </label>)}
    </fieldset>}
    {error&&<p role="alert" className="edu-contest__error">{error}</p>}
    <div className="edu-contest__actions">
      <button type="submit" className="edu-contest__primary" disabled={busy}>Сохранить изменения</button>
      <button type="button" className="edu-contest__secondary" disabled={busy} onClick={()=>setMode('closed')}>Отмена</button>
    </div>
  </form>;
}

function ReviewForm({row,rubric,seasonId,run,busy}:{row:Submission;rubric:Criterion[];seasonId:string;run:Run;busy:boolean}){
  const [office,setOffice]=useState<OfficeInfo>();
  const [verdict,setVerdict]=useState<'score'|'revision'|'reject'>('score');
  const [fileError,setFileError]=useState('');
  const [downloads,setDownloads]=useState<string[]>([]);
  const allowed=row.can_review===true&&row.assigned_to_me===true&&row.state==='submitted';
  const scoreBlock=verdict==='score'&&office?.required
    ?!office.scheduled?'Администратор ещё не назначил защиту. Можно сохранить черновик оценки.':
      Date.parse(office.scheduled)>Date.now()?'Итоговые баллы можно отправить после защиты: '+contestDate(office.scheduled)+'. Сейчас доступен черновик.':''
    :'';

  async function decide(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    const payload:Record<string,unknown>={submission_id:row.id,decision:verdict,comment:String(form.get('comment')??'').trim(),expected_revision:row.revision};
    if(verdict==='score')payload.scores=rubric.map((_,i)=>Number(form.get('points'+i)));
    await run('review',payload,verdict==='score'?'Баллы сохранены.':verdict==='revision'?'Заявка возвращена на доработку.':'Заявка отклонена.');
  }
  async function download(item:{id:string;name:string;path?:string}){
    if(!item.path?.startsWith('project/'+row.project_id+'/')||downloads.includes(item.id))return;
    setFileError('');setDownloads(a=>[...a,item.id]);
    try{
      const url=await fetchMedia(item.path);
      const anchor=document.createElement('a');
      anchor.href=url;
      anchor.download=Array.from(item.name||'Материал',c=>c.charCodeAt(0)<32?'_':c).join('').replace(/[/\\]/g,'_');
      anchor.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
    }catch{setFileError('Файл недоступен. Возможно, заявка уже не на рассмотрении.');}
    finally{setDownloads(a=>a.filter(id=>id!==item.id));}
  }
  return <Tile>
    <div className="edu-contest__row"><h4>{rowTitle(row)}</h4><span className="edu-contest__status">{stateText(row.state)}</span></div>
    <p><strong>Цель проекта:</strong> {row.goal||row.summary}</p>

    {safeContact(row.contact_url)&&<p><a className="edu-contest__text-action" href={row.contact_url??undefined} target="_blank" rel="noopener noreferrer">Открыть профиль для связи <ArrowRight size={15} aria-hidden="true"/></a></p>}
    {partArray(row.materials).length>0&&<section aria-label="Материалы заявки"><h5>Материалы заявки</h5>
      {fileError&&<p role="alert" className="edu-contest__error">{fileError}</p>}
      <ul className="edu-contest__rubric">{partArray(row.materials).map(item=><li key={item.id}><span>{item.name}</span>
        {item.path&&<button type="button" className="edu-contest__text-action" disabled={downloads.includes(item.id)} onClick={()=>void download(item)} aria-label={'Скачать '+item.name}><Download size={16} aria-hidden="true"/> {downloads.includes(item.id)?'Скачиваем…':'Скачать'}</button>}
      </li>)}</ul>
    </section>}
    {allowed?<form className="edu-contest__form" onSubmit={e=>void decide(e)}>
      <label>Решение<select value={verdict} onChange={e=>setVerdict(e.target.value as typeof verdict)}>
        <option value="score">Выставить баллы</option><option value="revision">Вернуть на доработку</option><option value="reject">Отклонить</option>
      </select></label>
      <OfficePanel mode="jury" row={row} ready={setOffice}/>{verdict==='score'&&<fieldset key={office?.draft?"draft":"empty"}><legend>Баллы по критериям</legend>{rubric.map((c,i)=><label key={seasonId+i}>{c.title} · максимум {c.max}<input defaultValue={office?.draft?.scores[i]??''} name={'points'+i} type="number" required min={0} max={c.max}/></label>)}</fieldset>}
      <label>Комментарий рецензента<textarea key={office?.draft?"saved":"new"} defaultValue={office?.draft?.comment} name="comment" required minLength={8} maxLength={600} rows={3}/></label>
      {scoreBlock&&<p role="status" className="edu-contest__muted">{scoreBlock}</p>}
      <button className="edu-contest__primary" type="submit" disabled={busy||Boolean(scoreBlock)}>Сохранить решение</button>
    </form>:<>{row.comment&&<p><strong>Решение:</strong> {row.comment}</p>}{row.earned!=null&&<p><strong>Баллы:</strong> {row.earned}</p>}</>}
  </Tile>;
}


function JuryManagement({detail,run,busy}:{detail:SeasonDetail;run:Run;busy:boolean}){
  const [handle,setHandle]=useState('');
  const [inputError,setInputError]=useState('');
  const [confirm,setConfirm]=useState(false);
  const jury=partArray(detail.jury);
  const published=detail.season.state==='published';
  async function appoint(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setInputError('');
    const cleaned=normalize(handle);
    if(!valid(cleaned)){setInputError('Укажите точный @юзернейм участника.');return;}
    if(await run('jury_appoint',{season_id:detail.season.id,handle:cleaned},'Член жюри добавлен.'))setHandle('');
  }
  return <Tile>
    <h4>Состав жюри</h4>
    <p>Член жюри получает только доступ к назначенным работам этого сезона, не права администратора.</p>
    {!jury.length?<p>Жюри пока не назначено.</p>:<ul className="edu-contest__rubric">
      {jury.map(j=><li key={j.handle}><span><strong>@{j.handle}</strong> · {j.active?'Назначено: '+j.assigned_count:'Отозван'}</span>
        {j.active&&!published&&<button className="edu-contest__secondary" type="button" disabled={busy} onClick={()=>void run('jury_revoke',{season_id:detail.season.id,handle:j.handle},'Участие в жюри отозвано.')}>Отозвать @{j.handle}</button>}
      </li>)}
    </ul>}
    {!published&&<>
      <form className="edu-contest__form" onSubmit={e=>void appoint(e)}>
        <label>Юзернейм члена жюри<input value={handle} onChange={e=>setHandle(e.target.value)} required maxLength={25} placeholder="@участник"/></label>
        {inputError&&<p className="edu-contest__error" role="alert">{inputError}</p>}
        <button className="edu-contest__primary" type="submit" disabled={busy}>Добавить в жюри</button>
      </form>
      <p>Распределение учитывает занятость жюри и исключает конфликт интересов. При равной нагрузке выбор случайный.</p>
      <label className="edu-contest__check"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> Распределить ещё не назначенные заявки</label>
      <button className="edu-contest__secondary" type="button" disabled={busy||!confirm||!jury.some(j=>j.active)} onClick={()=>void run('assign_pending',{season_id:detail.season.id},'Попытка распределения выполнена. Сверьте статусы заявок ниже.')}>Запустить распределение</button>
    </>}
  </Tile>;
}

function JuryDashboard({work,partial,choose,refresh}:{work:JuryWork[];partial:boolean;choose:(season:string,work?:string)=>void;refresh:()=>void}){
  const [scope,setScope]=useState<'all'|'open'|'done'>('all');
  const open=work.filter(item=>item.entry.state==='submitted').length;
  const list=work.filter(({entry})=>scope==='all'||(scope==='open')===(entry.state==='submitted'));
  return <section className="review-desk" aria-labelledby="review-desk-title">
    <div className="review-desk__heading"><div><p className="edu-contest__kicker">Моя очередь</p><h2 id="review-desk-title">Назначенные проекты</h2></div><button type="button" className="edu-contest__secondary" onClick={refresh}>Обновить</button></div>
    <div className="review-desk__metrics" role="group" aria-label="Фильтр назначений">
      {([{id:'all',name:'Всего назначено',count:work.length},{id:'open',name:'На рассмотрении',count:open},{id:'done',name:'Решение внесено',count:work.length-open}] as const).map(item=><button type="button" key={item.id} aria-pressed={scope===item.id} onClick={()=>setScope(item.id)}><strong>{item.count}</strong><span>{item.name}</span></button>)}
    </div>
    <div className="review-desk__guide" aria-label="Как проходит оценка"><strong>Порядок проверки</strong><p>Изучите материалы и критерии, сохраните черновик и отправьте итоговые баллы после защиты.</p></div>
    {partial&&<p role="alert">Не удалось загрузить часть назначений. Нажмите «Обновить».</p>}
    {!list.length?<Empty title={work.length?'Нет работ по этому фильтру':'В очереди пока пусто'}>{work.length?'Выберите «Всего назначено», чтобы вернуться к списку.':'Работы появятся после автоматического распределения администратором.'}</Empty>:
      <ul className="review-desk__work">{list.map(({season,entry})=><li key={entry.id}><JuryWorkCard season={season} entry={entry} choose={choose}/></li>)}</ul>}
  </section>;
}

function JuryWorkCard({season,entry,choose}:{season:Season;entry:Submission;choose:(season:string,work:string)=>void}){
  const [office,setOffice]=useState<OfficeInfo>();
  useEffect(()=>{
    const controller=new AbortController();
    readOfficeInfo(entry.id,controller.signal).then(result=>{if(!controller.signal.aborted)setOffice(result);},()=>{});
    return ()=>controller.abort();
  },[entry.id,entry.revision]);
  const materialCount=partArray(entry.materials).length;
  return <Tile>
    <div className="edu-contest__row"><span className="edu-contest__status">{stateText(entry.state)}</span><span className="edu-contest__muted">{season.title}</span></div>
    <h3>{rowTitle(entry)}</h3>
    <div className="review-desk__facts">
      <span><CalendarDays size={16} aria-hidden="true"/>{office?.scheduled?'Защита: '+contestDate(office.scheduled):office?.required?'Дата защиты не назначена':'Расписание в карточке работы'}</span>
      <span><FolderOpen size={16} aria-hidden="true"/>{materialCount?'Материалов: '+materialCount:'Материалы в карточке работы'}</span>
    </div>
    <div className="edu-contest__row">
      {office?.draft&&<span className="edu-contest__status">Черновик сохранён</span>}
      <button type="button" className="edu-contest__primary" onClick={()=>choose(season.id,entry.id)}>{entry.state==='submitted'?'Открыть на проверку':'Посмотреть решение'} <ArrowRight size={16} aria-hidden="true"/></button>
    </div>
  </Tile>;
}

export function JuryApplicationPage(){
  return <main className="edu-contest edu-contest--learner">
    <div className="edu-contest__wrap edu-contest__body">
      <Link className="edu-contest__text-action" to="/competitions"><ArrowLeft size={16} aria-hidden="true"/> Конкурсы</Link>
      <JuryApplication/>
    </div>
  </main>;
}

export function CompetitionPreview(){
  const [view,setView]=useState<'admin'|'jury'|'outcomes'|'gallery'>('admin');
  const names={admin:'Администратор',jury:'Член жюри',outcomes:'Итоги',gallery:'Витрина'};
  return <div className="edu-contest edu-contest--preview">
    <header className="edu-contest__hero"><div className="edu-contest__wrap edu-contest__hero-grid">
      <div><Link className="edu-contest__back" to="/competitions"><ArrowLeft size={16} aria-hidden="true"/> К рабочему разделу</Link>
      <p className="edu-contest__kicker">Учебное демо · вымышленные данные</p><h1>Как устроены конкурсы</h1>
      <p className="edu-contest__lead">Посмотрите четыре экрана без аккаунта. Эти примеры не относятся к реальным проектам и ничего не записывают в базу.</p></div>
    </div></header>
    <div role="region" className="edu-contest__wrap edu-contest__body" aria-label="Учебное демо конкурсов">
      <nav className="edu-contest__tabs" aria-label="Пример экранов">
        {(Object.keys(names) as (keyof typeof names)[]).map(key=><button key={key} type="button" aria-current={key===view?'page':undefined} onClick={()=>setView(key)}>{names[key]}</button>)}
      </nav>
      <div className="edu-contest__section">
        {view==='admin'&&<Tile><h2>Конкурсы и заявки</h2><p>Сезон «Учебный разрез»</p>
          <ul className="edu-contest__rubric"><li>Назначено работ <strong>2 (пример)</strong></li><li>Ожидает распределения <strong>1 (пример)</strong></li></ul>
          <p>Администратор управляет жюри, но не получает приватные материалы без отдельного назначения.</p>
        </Tile>}
        {view==='jury'&&<Tile><h2>Моя назначенная работа</h2><p>Учебный разрез · только пример</p>
          <ul className="edu-contest__rubric"><li>Обоснование и методика <strong>40</strong></li><li>Результат и доказательства <strong>40</strong></li><li>Ясность материалов <strong>20</strong></li></ul>
          <p>Член жюри оценивает материалы по критериям либо отправляет заявку на доработку с пояснением.</p>
        </Tile>}
        {view==='outcomes'&&<Tile><h2>Опубликованные итоги (пример)</h2><ol className="edu-contest__results"><li><span className="edu-contest__rank">1</span><span>Проект не опубликован</span></li><li><span className="edu-contest__rank">2</span><span>Учебный разрез</span><strong>82 / 100</strong></li></ol></Tile>}
        {view==='gallery'&&<Tile><h2>Витрина проектов (пример)</h2><span className="edu-contest__status">Защищён · 82 / 100</span><h3>Учебный разрез</h3><p>Как сравнить два сценария по результатам геологического моделирования. В витрине есть только одобренная командой карточка, закрытых вложений и контактов здесь нет.</p></Tile>}
      </div>
    </div>
  </div>;
}

