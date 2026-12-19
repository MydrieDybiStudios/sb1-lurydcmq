import {useState,useEffect} from 'react';
import {Link} from 'react-router-dom';
import {ArrowLeft, CalendarDays, FileText} from 'lucide-react';
import {supabase} from '../lib/supabaseClient';
import {contestDate,type Submission} from '../lib/competition';
import './contest-office.css';

type Info={scheduled?:string;format?:string;required?:boolean;recommendation?:string;teacher?:string;draft?:{scores:(number|null)[];comment:string}};
type Work=Submission & Info & {author:string;deadline:string;season:string;files:number};
export async function readOfficeInfo(id:string,signal:AbortSignal){
 const {data,error}=await supabase.rpc('edu_contest_office',{op:'info',args:{id}}).abortSignal(AbortSignal.any([signal,AbortSignal.timeout(9000)]));
 if(error||!data)throw Error('Недоступно');
 return data as Info;
}

async function office<T>(op:string,args:Record<string,unknown>={}){
 const {data,error}=await supabase.rpc('edu_contest_office',{op,args});
 if(error||data==null)throw new Error('Проверьте доступ и обновите страницу.');
 return data as T;
}

export function TeacherProjectStats(){
 const [jobs,set]=useState<Work[]>();
 const [failed,setFailed]=useState(false);
 useEffect(()=>{let live=true;office<Work[]>('teacher').then(rows=>{if(live)set(Array.isArray(rows)?rows:[]);},()=>{if(live)setFailed(true);});return()=>{live=false;};},[]);
 const scheduled=jobs?.filter(row=>Boolean(row.scheduled)).length;
 const recommendations=jobs?.filter(row=>Boolean(row.recommendation?.trim())).length;
 return <section className="teacher-project-stats" aria-labelledby="teacher-project-stats-title">
   <div><span className="teacher-office__eyebrow">Статистика проектов</span><h2 id="teacher-project-stats-title">Кабинет педагога</h2></div>
   {jobs?<dl><div><dt>Назначено</dt><dd>{jobs.length}</dd></div><div><dt>Защита назначена</dt><dd>{scheduled}</dd></div><div><dt>Есть рекомендация</dt><dd>{recommendations}</dd></div></dl>:<p role="status">{failed?'Статистика пока недоступна.':'Загружаем статистику…'}</p>}
   <Link to="/cabinet#teacher-office">Перейти к проектам</Link>
 </section>;
}

export function TeacherOffice({embedded=false}:{embedded?:boolean}){
 const Container=embedded?'div':'main';
 const [jobs,set]=useState<Work[]>(),[error,fail]=useState(false),[tick,reload]=useState(0);
 const [filter,setFilter]=useState<'all'|'scheduled'|'revision'>('all');
 useEffect(()=>{let live=true;fail(false);office<Work[]>('teacher').then(r=>{if(live)set(Array.isArray(r)?r:[])}).catch(()=>{if(live)fail(true)});return()=>{live=false}},[tick]);
 const all=jobs??[];
 const due=all.filter(j=>j.scheduled).length;
 const revisions=all.filter(j=>j.state==='revision').length;
 const next=[...all].filter(j=>j.scheduled&&Date.parse(j.scheduled)>=Date.now()).sort((a,b)=>Date.parse(a.scheduled!)-Date.parse(b.scheduled!))[0];
 const recommended=all.filter(j=>Boolean(j.recommendation?.trim())).length;
 const visible=all.filter(j=>filter==='all'||(filter==='scheduled'?Boolean(j.scheduled):j.state==='revision'));
 return <Container className={'teacher-office'+(embedded?' teacher-office--embedded':'')}>
   <header>{!embedded&&<Link to="/competitions"><ArrowLeft size={17}/> Конкурсы</Link>}
   <span className="teacher-office__eyebrow">Югра.Нефть · Проектная работа</span>
   <h1>Кабинет педагога</h1><p>Подготовка к защите, материалы и рекомендации по назначенным вам проектам.</p></header>
   <section aria-labelledby="teacher-assignments">
    <div className="teacher-office__heading"><div><span className="teacher-office__eyebrow">Мои назначения</span><h2 id="teacher-assignments">Подготовка к защите</h2></div>
    <button type="button" className="teacher-office__refresh" onClick={()=>{set(undefined);reload(n=>n+1);}}>Обновить</button></div>
    {jobs&&<div className="teacher-office__metrics" role="group" aria-label="Фильтр проектов">
      {([{id:'all',text:'Все работы',count:all.length},{id:'scheduled',text:'Защита назначена',count:due},{id:'revision',text:'На доработке',count:revisions}] as const).map(item=>
        <button key={item.id} type="button" aria-pressed={filter===item.id} onClick={()=>setFilter(item.id)}><strong>{item.count}</strong><span>{item.text}</span></button>
      )}
    </div>}
    {jobs&&<div className="teacher-office__overview">
     <article className="teacher-office__brief"><CalendarDays size={21} aria-hidden="true"/><div><h3>Ближайшая защита</h3>
       {next?<><strong>{next.title}</strong><p>{contestDate(next.scheduled!)} · {next.format}</p><a href={'#teacher-work-'+next.id} onClick={()=>setFilter('all')}>Открыть работу</a></>:<p>Предстоящих защит пока нет.</p>}</div></article>
     <article className="teacher-office__brief"><FileText size={21} aria-hidden="true"/><div><h3>Рекомендации</h3>
       <p>Отправлено: <strong>{recommended} из {all.length}</strong></p><p>Проверьте цель, выводы и готовность материалов к защите.</p></div></article>
    </div>}
    {error?<div role="alert" className="teacher-office__empty">Не удалось получить назначения. Обновите страницу.</div>:!jobs?<p role="status" className="teacher-office__empty">Загружаем проекты…</p>:
    !visible.length?<div className="teacher-office__empty"><FileText size={25} aria-hidden="true"/><h3>{all.length?'Нет работ по этому фильтру':'Пока нет назначенных проектов'}</h3><p>{all.length?'Выберите «Все работы», чтобы вернуться к списку.':'Когда организатор назначит вам проект, здесь появятся сроки и форма рекомендации.'}</p></div>:
    <div className="teacher-office__list">{visible.map(j=><article key={j.id} id={'teacher-work-'+j.id} className="teacher-office__card">
      <div><div className="teacher-office__card-state"><small>{j.season} · {j.author}</small><span>{j.state==='revision'?'На доработке':j.scheduled?'Защита назначена':'Ожидает защиты'}</span></div>
      <h3>{j.title}</h3><p>{j.goal}</p>
      <ul className="teacher-office__facts"><li><CalendarDays size={17} aria-hidden="true"/> {j.scheduled?j.format+' · '+contestDate(j.scheduled):'Приём до '+contestDate(j.deadline)}</li>
      <li><FileText size={17} aria-hidden="true"/> {j.files?'Материалов: '+j.files:'Материалы не приложены'}</li></ul></div>
      <div className="teacher-office__recommendation"><OfficePanel row={j} mode="teacher" initial={j} onRecommendation={message=>set(current=>current?.map(item=>item.id===j.id?{...item,recommendation:message}:item))}/></div>
    </article>)}</div>}
   </section>
 </Container>;
}
export function OfficePanel({row,mode,initial,ready,onRecommendation}:{row:Submission;mode:'admin'|'teacher'|'author'|'jury';initial?:Info;ready?:(v:Info)=>void;onRecommendation?:(message:string)=>void}){
 const [info,set]=useState<Info|undefined>(initial),[notice,say]=useState(''),[busy,wait]=useState(false);
 const [decision,choose]=useState('admit');
 useEffect(()=>{if(initial)return;let live=true;
 office<Info>('info',{id:row.id}).then(v=>{if(live){set(v);ready?.(v)}}).catch(()=>{if(live)say('Сведения о защите недоступны.')});
 return()=>{live=false}},[row.id,row.revision,initial,ready]);
 async function send(op:string,data:Record<string,unknown>){
 if(busy)return;
 wait(true);say('');
 try{await office(op,{id:row.id,revision:row.revision,...data});
 if(['revision','reject','admit','teacher_set'].includes(op)){window.location.reload();return}
 if(op==='recommend')onRecommendation?.(String(data.message??'').trim());
 say(op==='draft'?'Черновик сохранён. Он виден только вам.':'Рекомендация отправлена автору.');
 }catch{say('Не удалось сохранить. Проверьте назначение, дату и статус заявки.')}finally{wait(false)}
 }
 const editable=row.state==='submitted'||row.state==='revision';
 return <div className="contest-office">
 {mode!=='teacher'&& (info?.scheduled?<p>Защита · {contestDate(info.scheduled)} · {info.format}</p>:info?.required&&row.state==='submitted'&&<p>Решение о допуске ещё не принято.</p>)}
 {mode==='author'&&info?.recommendation&&<p><b>Рекомендация педагога</b> {info.recommendation}</p>}
 {mode==='teacher'&&<form onSubmit={e=>{e.preventDefault();void send('recommend',{message:new FormData(e.currentTarget).get('message')})}}>
 <label>Рекомендация участнику<textarea required minLength={5} maxLength={800} name="message" rows={4} defaultValue={info?.recommendation} placeholder="Что стоит уточнить или проверить перед защитой?"/></label><button disabled={busy}>{busy?'Отправляем…':'Отправить рекомендацию'}</button></form>}
 {mode==='jury'&&info&&editable&&<button type="button" disabled={busy} onClick={e=>{
 const form=e.currentTarget.closest('form');if(!form)return;
 const values=new FormData(form);void send('draft',{message:values.get('comment'),scores:Array.from(form.querySelectorAll<HTMLInputElement>('input[name^="points"]'),n=>n.value===''?null:Number(n.value))})
 }}>{info.draft?'Обновить черновик':'Сохранить черновик'}</button>}
 {mode==='admin'&&editable&&info&&<details><summary>Педагог и допуск к защите</summary>
 <form onSubmit={e=>{e.preventDefault();void send('teacher_set',{handle:String(new FormData(e.currentTarget).get('handle')).trim()})}}>
 <label>Педагог по @юзернейму<input name="handle" required pattern="@?[a-zA-Z0-9_]{3,24}" defaultValue={info.teacher||''}/></label>
 <button disabled={busy}>Назначить педагога</button>{info.teacher&&<button type="button" disabled={busy} onClick={()=>void send('teacher_set',{handle:''})}>Снять назначение</button>}</form>
 {row.state==='submitted'&&<form onSubmit={e=>{e.preventDefault();const v=new FormData(e.currentTarget);void send(decision,decision==='admit'?{scheduled:new Date(String(v.get('when'))).toISOString(),format:v.get('format')}:{message:v.get('reason')})}}>
 <label>Решение<select value={decision} onChange={e=>choose(e.target.value)}><option value="admit">Допустить к защите</option><option value="revision">Вернуть на доработку</option><option value="reject">Отклонить</option></select></label>
 {decision==='admit'?<><label>Дата и время на вашем устройстве<input type="datetime-local" name="when" required/></label><label>Формат<select name="format"><option>Онлайн</option><option>Очно</option><option>Смешанный</option></select></label></>:<label>Причина для автора<textarea name="reason" minLength={8} maxLength={600} required/></label>}
 <button disabled={busy}>Подтвердить решение</button></form>}</details>}
 {notice&&<p role="status">{notice}</p>}</div>
}
export type OfficeInfo=Info;


