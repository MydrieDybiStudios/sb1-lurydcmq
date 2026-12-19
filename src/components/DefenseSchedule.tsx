import { useCallback,useEffect,useState } from 'react';
import { CalendarClock, FileCheck2 } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
type Criterion={title:string;max:number};
type Plan={version:number;starts:string;local_start:string;zone:string;format:string;place:string;rubric:Criterion[];score:number[]|null;earned:number|null;maximum:number;comment:string|null;graded:string|null};
type Progress={plan:Plan|null;recommendations:{type:string;reason:string;mentor:string;date:string}[]};
const zones=['Asia/Yekaterinburg','Europe/Moscow','Europe/Samara','Asia/Omsk','Asia/Novosibirsk','Asia/Krasnoyarsk','Asia/Irkutsk','Asia/Yakutsk','Asia/Vladivostok','Asia/Magadan','Asia/Kamchatka','UTC'];
const formats:Record<string,string>={in_person:'Очно',remote:'Онлайн',hybrid:'Гибридно'};
function providedMeetingUrl(value:string){
 try {
   const link=new URL(value);
   return link.protocol==='https:'&&!link.username&&!link.password&&value===value.trim()?link.href:null;
 }catch{return null}
}
const initial=[{title:'Содержание и обоснование',max:40},{title:'Результаты и выводы',max:40},{title:'Представление проекта',max:20}];
export default function DefenseSchedule({id,state,admin=false,owner=false,mentor=false}:{id:string;state?:string;admin?:boolean;owner?:boolean;mentor?:boolean}){
 const [data,setData]=useState<Progress>(),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const refresh=useCallback(async()=>{
   const {data,error}=await supabase.rpc('edu_defense_progress',{project_id:id}).abortSignal(AbortSignal.timeout(15000));
   if(error){setError('Не удалось загрузить расписание и решение. Обновите данные.');return}
   setData(data as Progress);setError('');
 },[id]);
 useEffect(()=>{void refresh();window.addEventListener('focus',refresh);return ()=>window.removeEventListener('focus',refresh)},[refresh]);
 async function run(rpc:string,args:Record<string,unknown>,done:string){
   if(busy)return;
   setBusy(true);setError('');setMessage('');
   try{
     const result=await supabase.rpc(rpc,{project_id:id,...args}).abortSignal(AbortSignal.timeout(15000));
     if(result.error){
       if(result.error.code==='40001')throw Error('Данные уже обновил другой администратор. Нажмите «Обновить» и проверьте решение.');
       if(result.error.message?.includes('unambiguously'))throw Error('В этом часовом поясе такого времени нет или оно повторяется. Выберите другое время.');
       if(result.error.message?.includes('next two years'))throw Error('Выберите дату в будущем, не более чем на два года вперёд.');
       throw Error('Сервер не принял изменения. Проверьте дату, критерии, баллы и текст заключения.');
     }
     await refresh();setMessage(done);window.dispatchEvent(new Event('edu-defense-changed'));
   }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 const plan=data?.plan;
 const meetingUrl=plan&&plan.format!=='in_person'?providedMeetingUrl(plan.place):null;
 if(!state)return null;
 return <div className="defense-followup">
  <header className="defense-followup__title"><CalendarClock size={21} aria-hidden="true"/><div><h3>Проведение защиты</h3><p>Расписание, критерии и официальный результат.</p></div></header>
  {error&&<p role="alert">{error} <button type="button" className="defense-link" onClick={()=>void refresh()}>Обновить</button></p>}
  {message&&<p role="status">{message}</p>}
  {!data&&!error&&<p role="status">Загружаем сведения о защите…</p>}
  {!!data?.recommendations.length&&<div className="defense-recs"><h4>Рекомендации наставников</h4><p>Рекомендация не меняет статус допуска к защите.</p>
    {data.recommendations.map((r,i)=><blockquote key={r.mentor+i}><strong>{r.mentor} · {r.type==='recommend'?'Рекомендует допустить':'Предлагает доработать'}</strong><p>{r.reason}</p></blockquote>)}</div>}
  {!owner&&!admin&&mentor&&state==='submitted'&&data&&<form onSubmit={e=>{
    e.preventDefault();const f=new FormData(e.currentTarget);
    void run('edu_defense_mentor_recommend',{recommendation:f.get('recommendation'),reason:String(f.get('reason')).trim()},'Рекомендация отправлена. Окончательное решение примет администратор.');
  }}><label>Рекомендация<select name="recommendation"><option value="recommend">Рекомендовать допуск</option><option value="revise">Предложить доработку</option></select></label>
    <label>Комментарий<textarea name="reason" minLength={8} maxLength={500} required rows={2}/></label><button type="submit" className="defense-secondary" disabled={busy}>Отправить рекомендацию</button>
  </form>}
  {state!=='approved'&&data&&<p>Расписание появится после допуска проекта к защите.</p>}
  {state==='approved'&&data&&!plan&&<p>Дата пока не назначена. Команда получит уведомление после назначения.</p>}
  {plan&&<div className="defense-plan-summary">
    <div className="defense-plan-summary__where"><strong>{new Date(plan.starts).toLocaleString('ru-RU',{timeZone:plan.zone,dateStyle:'full',timeStyle:'short'})}</strong><span>{plan.zone} · {formats[plan.format]}</span>
      {plan.place&&(meetingUrl?<a className="defense-link" href={meetingUrl} rel="noopener noreferrer" target="_blank">Открыть ссылку на встречу</a>:<span className="defense-place">{plan.place}</span>)}</div>
    <div><h4>Критерии</h4><ul className="defense-points">{plan.rubric.map((c,i)=><li key={c.title}><span>{c.title}</span><b>{plan.score?plan.score[i]+' / ':''}{c.max} баллов</b></li>)}</ul></div>
    {plan.graded&&<div className="defense-result"><FileCheck2 size={20}/><div><h4>Итоговая оценка: {plan.earned} из {plan.maximum}</h4><p>{plan.comment}</p></div></div>}
  </div>}
  {admin&&!owner&&state==='approved'&&data&&!plan?.graded&&<ScheduleForm key={plan?.version??0} plan={plan} busy={busy} save={args=>void run('edu_defense_schedule',args,'Расписание и критерии сохранены. Команде отправлено уведомление.')}/>}
  {admin&&!owner&&plan&&!plan.graded&&<>{Date.parse(plan.starts)>Date.now()?<p>Оценку можно выставить после начала защиты.</p>:
    <form className="defense-plan-form" onSubmit={e=>{
      e.preventDefault();const f=new FormData(e.currentTarget);
      void run('edu_defense_assess',{expected_version:plan.version,points:plan.rubric.map((_,i)=>Number(f.get('score-'+i))),final_comment:String(f.get('comment')).trim()},'Итоговая оценка опубликована для команды.');
    }}><h4>Итоговая оценка</h4>
      {plan.rubric.map((c,i)=><label key={c.title}>{c.title} · до {c.max}<input type="number" name={'score-'+i} min={0} max={c.max} step={1} required/></label>)}
      <label>Итоговый комментарий<textarea name="comment" minLength={8} maxLength={1000} rows={3} required/></label>
      <button className="defense-primary" type="submit" disabled={busy}>Опубликовать оценку</button>
    </form>}</>}
 </div>;
}
function ScheduleForm({plan,busy,save}:{plan?:Plan|null;busy:boolean;save:(args:Record<string,unknown>)=>void}){
 const [rows,setRows]=useState(plan?.rubric??initial);
 const [zone,setZone]=useState(plan?.zone??'Asia/Yekaterinburg');
 return <form className="defense-plan-form" onSubmit={e=>{
   e.preventDefault();const f=new FormData(e.currentTarget);
   save({expected_version:plan?.version??0,local_start:f.get('start'),timezone_name:zone.trim(),meeting_format:f.get('format'),
     meeting_place:String(f.get('place')??'').trim(),criteria:rows.map(x=>({title:x.title.trim(),max:x.max}))});
 }}><h4>{plan?'Изменить расписание и критерии':'Назначить защиту'}</h4>
  <div className="defense-plan-form__grid">
   <label>Местная дата и время<input name="start" type="datetime-local" required defaultValue={plan?.local_start}/></label>
   <label>Часовой пояс<input name="timezone" list="edu-defense-zones" required value={zone} onChange={e=>setZone(e.target.value)} maxLength={64}/>
   <datalist id="edu-defense-zones">{zones.map(v=><option key={v} value={v}/>)}</datalist></label>
   <label>Формат<select name="format" defaultValue={plan?.format??'in_person'}>{Object.entries(formats).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
   <label>Место или готовая ссылка<input name="place" defaultValue={plan?.place} placeholder="Необязательно" maxLength={350}/></label>
  </div>
  <h4>Критерии оценки</h4>
  {rows.map((r,i)=><div className="defense-rubric-row" key={i}>
    <label>Критерий {i+1}<input required minLength={2} maxLength={100} value={r.title} onChange={e=>{const title=e.target.value;setRows(v=>v.map((x,j)=>j===i?{...x,title}:x));}}/></label>
    <label>Макс. баллов<input required type="number" min={1} max={100} value={r.max||''} onChange={e=>{const max=Number(e.target.value);setRows(v=>v.map((x,j)=>j===i?{...x,max}:x));}}/></label>
    <button type="button" className="defense-link" disabled={rows.length<=1||busy} onClick={()=>setRows(v=>v.filter((_,j)=>j!==i))}>Убрать</button>
  </div>)}
  <div className="defense-actions"><button type="button" className="defense-secondary" disabled={rows.length>=10||busy} onClick={()=>setRows(v=>[...v,{title:'',max:10}])}>Добавить критерий</button>
   <button type="submit" className="defense-primary" disabled={busy}>Сохранить расписание</button></div>
 </form>;
}