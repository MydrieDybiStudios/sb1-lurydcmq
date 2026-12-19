import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { competition, contestDate } from '../lib/competition';

type State='pending'|'approved'|'rejected'|'cancelled';
type Application={id:string;handle:string;reason:string;state:State;comment:string|null;created_at:string;decided_at:string|null;organization:string;role_title:string;work_email?:string|null;proof_url?:string|null;verification_method?:string|null;verification_note?:string|null;verified_at?:string|null};
const labels:Record<State,string>={pending:'На рассмотрении',approved:'Одобрена',rejected:'Не одобрена',cancelled:'Отозвана'};
const explain=(err:unknown)=>err instanceof Error?err.message:'Запрос не выполнен. Повторите попытку.';
const methods:Record<string,string>={official_directory:'Официальный список сотрудников',work_email_confirmed:'Рабочая почта подтверждена',organization_confirmed:'Организация подтвердила сведения'};
function proofUrl(value?:string|null){try{if(!value)return null;const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&u.hostname.includes('.')?u.toString():null;}catch{return null;}}

export function JuryApplication(){
  const [record,setRecord]=useState<Application|null>();
  const [loadError,setLoadError]=useState('');
  const [message,setMessage]=useState('');
  const [actionError,setActionError]=useState('');
  const [busy,setBusy]=useState(false);
  const [ack,setAck]=useState(false);
  const [retry,setRetry]=useState(0);
  const [clock,setClock]=useState(()=>Date.now());
  const canRetryAt=record&&(record.state==='cancelled'||record.state==='rejected')?Date.parse(record.created_at)+300000:0;
  const cooldown=canRetryAt>clock;
  useEffect(()=>{
    if(!cooldown)return;
    const timeout=window.setTimeout(()=>setClock(Date.now()),Math.max(0,canRetryAt-Date.now())+100);
    return()=>window.clearTimeout(timeout);
  },[canRetryAt,cooldown]);
  useEffect(()=>{
    let active=true;
    competition<Application|null>('jury_application').then(value=>{if(active){setRecord(value);setLoadError('');}},err=>{if(active)setLoadError(explain(err));});
    return()=>{active=false;};
  },[retry]);
  async function mutate(action:'jury_apply'|'jury_withdraw',payload:Record<string,unknown>={}){
    if(busy)return;
    setBusy(true);setActionError('');setMessage('');
    try{
      const next=await competition<Application>(action,payload);
      setRecord(next);setAck(false);setClock(Date.now());
      setMessage(action==='jury_apply'?'Заявка отправлена.':'Заявка отозвана.');
    }catch(err){setActionError(explain(err));}
    finally{setBusy(false);}
  }
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(!ack)return;
    const form=new FormData(e.currentTarget);
    const get=(key:string)=>String(form.get(key)??'').trim();
    const reason=get('reason'),organization=get('organization'),role_title=get('role_title'),work_email=get('work_email'),proof_url=get('proof_url');
    if(organization.length<3||role_title.length<3){setActionError('Укажите организацию и должность.');return;}
    if(!work_email&&!proof_url){setActionError('Укажите рабочий email или ссылку на официальную страницу организации.');return;}
    if(proof_url&&!proofUrl(proof_url)){setActionError('Ссылка должна вести на официальную HTTPS-страницу организации.');return;}
    if(reason.length<20){setActionError('Напишите не менее 20 символов о вашем опыте.');return;}
    void mutate('jury_apply',{reason,organization,role_title,work_email:work_email||undefined,proof_url:proof_url||undefined,acknowledges_conflicts:true});
  }
  return <article className="edu-contest__tile" aria-labelledby="edu-jury-application-title">
    <h2 id="edu-jury-application-title">Стать членом жюри</h2>
    <p>Расскажите об опыте, который поможет оценивать проекты. Администратор вручную сверит вашу связь с организацией. Рабочий email или подтверждающая ссылка видны только вам и уполномоченным администраторам. Одобрение не даёт доступ к работам: администратор отдельно назначает вас в жюри конкретного сезона.</p>
    {loadError?<div role="alert" className="edu-contest__error">{loadError}<button type="button" className="edu-contest__secondary" onClick={()=>{setLoadError('');setRetry(v=>v+1);}}>Повторить</button></div>:
      record===undefined?<p role="status">Проверяем статус заявки…</p>:<>
        {message&&<p className="edu-contest__note" role="status">{message}</p>}
        {actionError&&<p className="edu-contest__error" role="alert">{actionError}</p>}
        {record&&<><p><strong>Статус:</strong> {labels[record.state]}</p>
          {record.organization&&<p><strong>Организация:</strong> {record.organization} · {record.role_title}</p>}
          {record.comment&&<p><strong>Ответ администратора:</strong> {record.comment}</p>}</>}
        {record?.state==='pending'&&<button className="edu-contest__secondary" type="button" disabled={busy} onClick={()=>void mutate('jury_withdraw')}>Отозвать заявку</button>}
        {cooldown&&<p role="status">Подать новую заявку можно через пять минут после отправки предыдущей.</p>}
        {(!record||record.state==='cancelled'||record.state==='rejected')&&!cooldown&&<form className="edu-contest__form" onSubmit={submit}>
          <label>Организация<input name="organization" required minLength={3} maxLength={160} placeholder="Название учебного заведения или компании"/></label>
          <label>Должность или профессиональная роль<input name="role_title" required minLength={3} maxLength={120}/></label>
          <fieldset><legend>Подтверждение связи с организацией: хотя бы один вариант</legend>
            <label>Рабочий email<input name="work_email" type="email" maxLength={254} placeholder="name@organization.ru"/></label>
            <label>Официальная страница организации<input name="proof_url" type="url" maxLength={400} spellCheck={false} placeholder="https://organization.ru/staff/..."/></label>
            <p>Подойдёт публичная страница, где указана ваша роль. Телефон, документы и сканы не нужны. Сервис не отправляет письма и не открывает ссылку автоматически.</p>
          </fieldset>
          <label>Опыт и мотивация<textarea name="reason" rows={4} minLength={20} maxLength={600} required placeholder="Например, какие проекты вы уже оценивали или в чём можете помочь. Не указывайте телефон, адрес и контактные ссылки."/></label>
          <label className="edu-contest__check"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/> Не буду оценивать свои работы и работы своей команды.</label>
          <button className="edu-contest__primary" type="submit" disabled={busy||!ack}>Подать заявку в жюри</button>
        </form>}
      </>}
  </article>;
}

export function JuryApplicationQueue(){
  const [offset,setOffset]=useState(0);
  const [queue,setQueue]=useState<Application[]>();
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    let active=true;
    competition<Application[]>('jury_application_queue',{offset}).then(value=>{if(active){setQueue(Array.isArray(value)?value:[]);setError('');}},err=>{if(active)setError(explain(err));});
    return()=>{active=false;};
  },[offset,reload]);
  const decide=useCallback(async(record:Application,e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();if(busy)return;
    const form=new FormData(e.currentTarget);
    const decision=form.get('decision');
    const comment=String(form.get('comment')??'').trim();
    const verification_method=String(form.get('verification_method')??'');
    const verification_note=String(form.get('verification_note')??'').trim();
    if(decision!=='approved'&&decision!=='rejected'){setError('Выберите решение.');return;}
    if((decision==='rejected'||comment.length>0)&&comment.length<8){setError('Для отказа нужно пояснение не короче 8 символов.');return;}
    if(decision==='approved'&&(!methods[verification_method]||verification_note.length<12)){
      setError('Для одобрения выберите способ ручной проверки и опишите её в закрытой записи (12–500 символов).');return;
    }
    setError('');setNotice('');setBusy(true);
    try{
      await competition('jury_application_review',{application_id:record.id,decision,comment, ...(decision==='approved'?{verification_method,verification_note}:{})});
      setNotice(decision==='approved'?'Заявка одобрена. Назначьте члена жюри отдельно в нужном сезоне.':'Решение об отказе сохранено.');
      setReload(v=>v+1);
    }catch(err){setError(explain(err));}
    finally{setBusy(false);}
  },[busy]);
  return <section className="edu-contest__subsection" aria-label="Заявки в жюри">
    <div><p className="edu-contest__kicker">Только для администратора</p><h2>Заявки в жюри</h2>
    <p className="edu-contest__muted">Одобренный кандидат становится доступен для назначения. Ни одна работа не открывается только по факту одобрения.</p></div>
    {notice&&<p role="status" className="edu-contest__note">{notice}</p>}
    {error&&<div role="alert" className="edu-contest__error">{error}<button type="button" className="edu-contest__secondary" onClick={()=>{setError('');setReload(v=>v+1);}}>Обновить</button></div>}
    {!queue&&!error&&<p role="status">Загружаем заявки…</p>}
    {queue?.length===0&&<p className="edu-contest__empty">На этой странице заявок нет.</p>}
    {queue?.length?<ul className="edu-contest__stack">{queue.map(record=><li className="edu-contest__tile" key={record.id}>
      <div className="edu-contest__row"><h3>{record.handle?'@'+record.handle:'Участник без юзернейма'}</h3><span className="edu-contest__status">{labels[record.state]}</span></div>
      <p className="edu-contest__muted">Подана {contestDate(record.created_at)}</p>
      <p><strong>Организация:</strong> {record.organization||'Не указана'} · {record.role_title||'Роль не указана'}</p>
      {record.work_email&&<p><strong>Рабочий email:</strong> {record.work_email}</p>}
      {proofUrl(record.proof_url)&&<p><a className="edu-contest__text-action" href={proofUrl(record.proof_url)??undefined} target="_blank" rel="noopener noreferrer">Открыть подтверждающую страницу организации</a></p>}
      <p><strong>Опыт и мотивация:</strong> {record.reason}</p>
      {record.state==='pending'?<form className="edu-contest__form" onSubmit={e=>void decide(record,e)}>
        <label>Решение<select name="decision" required defaultValue=""><option value="">Выберите решение</option><option value="approved">Одобрить заявку</option><option value="rejected">Отклонить заявку</option></select></label>
        <label>Пояснение заявителю (обязательно для отказа)<textarea name="comment" rows={3} minLength={8} maxLength={500}/></label>
        <fieldset><legend>Подтверждение организации (для одобрения)</legend>
          <p>Заполните только после реальной проверки. Внутреннюю запись видят администраторы; не вносите в неё документы, номера и лишние контакты.</p>
          <label>Как проверили<select name="verification_method" defaultValue=""><option value="">Выберите способ</option>{Object.entries(methods).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
          <label>Закрытая запись о проверке<textarea name="verification_note" rows={3} maxLength={500}/></label>
        </fieldset>
        <button type="submit" className="edu-contest__primary" disabled={busy}>Сохранить решение</button>
      </form>:<>
        {record.comment&&<p><strong>Ответ:</strong> {record.comment}</p>}
        {record.verification_method&&record.verified_at&&<p><strong>Проверено:</strong> {methods[record.verification_method]} · {contestDate(record.verified_at)}</p>}
        {record.verification_note&&<p><strong>Закрытая запись:</strong> {record.verification_note}</p>}
        {record.state==='approved'&&<Link to="/admin/competitions" className="edu-contest__text-action">Открыть сезоны и назначить в жюри</Link>}
      </>}
    </li>)}</ul>:null}
    <div className="edu-contest__actions">{offset>0&&<button className="edu-contest__secondary" type="button" onClick={()=>{setQueue(undefined);setOffset(v=>Math.max(0,v-25));}}>Назад</button>}
      {(queue?.length??0)>=25&&<button className="edu-contest__secondary" type="button" onClick={()=>{setQueue(undefined);setOffset(v=>v+25);}}>Далее</button>}</div>
  </section>;
}

