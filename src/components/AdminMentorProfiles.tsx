import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { UserRound, ShieldCheck, ArrowLeft, Award, FileBadge2, BookOpen, FolderKanban } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { enabled } from '../lib/connected';
import { mentorCategories } from '../lib/mentorCategories';
import { mentorReviewChanged, useMentorReviewChanges } from '../lib/mentorAdminUpdates';
import './mentor-access.css';
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const stamps={pending:'На рассмотрении',approved:'Одобрена',declined:'Отклонена'} as const;
const date=(value?:string)=>value&&!isNaN(Date.parse(value))?new Date(value).toLocaleDateString('ru-RU'):'Дата не указана';

type AffiliationProof = {position_title:string;work_email:string;confirm_url?:string;revision:string};
type QueueRow = {
  id: string; display: string; handle?: string; organization: string; category: keyof typeof mentorCategories;
  school_student: boolean; self: boolean; active_account: boolean;
  status: keyof typeof stamps; updated_at: string; reason?: string;
};

export function MentorReviewQueue() {
  const [params,setParams]=useSearchParams();
  const picked=params.get('application')??'';
  const applicant=uuid.test(picked)?picked:null;
  const ask=params.get('status');
  const filter=ask==='approved'||ask==='declined'?ask:'pending';
  const [rows, setRows] = useState<QueueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [rev, refresh] = useState(0);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [decision, setDecision] = useState<{ row: QueueRow; approved: boolean }>();
  const [busy, setBusy] = useState(false);
  const [proof, setProof] = useState<AffiliationProof|null>();
  const tick=useCallback(()=>refresh(n=>n+1),[]);
  useMentorReviewChanges(enabled,tick);
  function changeFilter(value:keyof typeof stamps){
    setPage(0);setRows([]);setDecision(undefined);setStatus('');setLoading(true);
    setParams(value==='pending'?{}:{status:value});tick();
  }
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    supabase.rpc('edu_admin_mentor_requests',{page_offset:page*25,status_filter:filter,applicant}).then(({data,error}) => {
      if (!active) return;
      if (error || !Array.isArray(data)) setError('Не удалось загрузить заявки наставников.');
      else { setRows(data); setError(''); }
      setLoading(false);
    });
    return () => { active = false; };
  },[page,rev,applicant,filter]);
  async function beginReview(row:QueueRow,approved:boolean) {
    setError('');setProof(undefined);setDecision({row,approved});
    if(!approved) return;
    setBusy(true);
    const {data,error}=await supabase.rpc('edu_mentor_affiliation_review_details',{subject:row.id});
    setBusy(false);
    if(error){setProof(null);setError('Не удалось открыть сведения для проверки.');return;}
    setProof(data);
  }
  async function review(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!decision || busy) return;
    const form = new FormData(e.currentTarget);
    const reason = String(form.get('reason') ?? '').trim();
    if(decision.approved&&!proof) return;
    if (reason.length < 8) { setError('Укажите причину от 8 символов. Она будет доступна заявителю.'); return; }
    setBusy(true);
    setError('');
    const { data, error } = await supabase.rpc('edu_review_mentor_affiliation',{subject:decision.row.id,approved:decision.approved,reason_text:reason,
      verification_method:decision.approved?String(form.get('method')??''):null,
      verification_note:decision.approved?String(form.get('verification')??'').trim():null,expected_revision:decision.approved?proof?.revision:null});
    setBusy(false);
    if (error) { setError('Не удалось сохранить решение. Если сведения изменились, откройте заявку повторно.'); return; }
    setStatus(data === true ? 'Решение сохранено. Заявитель получит уведомление.' : 'Эту заявку уже рассмотрели.');
    setDecision(undefined);
    if (rows.length === 1 && page > 0) setPage(page-1);
    else tick();
    window.dispatchEvent(new Event(mentorReviewChanged));
  }
  return <section className="sheet mentor-admin-page">
    <div className="mentor-application-heading"><ShieldCheck size={22} aria-hidden="true"/><h2>Заявки наставников</h2></div>
    <p>Проверьте организацию и статус. Одобрение даёт доступ к наставничеству и не меняет права аккаунта.</p>
    {applicant ? <button className="subtle" type="button" onClick={()=>changeFilter('pending')}>← Все заявки</button> :
       <div className="mentor-admin-filters" role="group" aria-label="Статусы заявок">
         {(Object.keys(stamps) as Array<keyof typeof stamps>).map(key=><button key={key} className="subtle" type="button" aria-pressed={key===filter} disabled={busy} onClick={()=>changeFilter(key)}>{key==='approved'?'Одобренные':key==='declined'?'Отклонённые':stamps[key]}</button>)}
       </div>}
    {!enabled ? <p>Сервис пока недоступен.</p> : loading ? <p role="status">Загрузка заявок…</p> : !rows.length && !error ? <p>{applicant?'Заявка не найдена.':'Заявок с таким статусом нет.'}</p> : null}
    {rows.map(row => <div className="mentor-admin-row" key={row.id}>
      <div><span className="mentor-admin-status" data-status={row.status}>{stamps[row.status]}</span><br/><strong>{row.display}{row.handle && ' · @'+row.handle}</strong><p>{mentorCategories[row.category]} · {row.organization} · {date(row.updated_at)}</p>
        {row.reason&&row.status!=='pending'&&<p>Причина: {row.reason}</p>}
        {row.self && <p>Свою заявку должен рассмотреть другой администратор.</p>}
        {row.school_student && <p>Школьный статус подтверждён системой. Одобрение недоступно.</p>}
      </div>
      <Link className="subtle" to={'/admin/users/'+row.id}>Открыть профиль</Link>
      {row.status==='pending'&&!row.self && <div className="actions">
        <button type="button" disabled={busy || row.school_student || row.active_account===false} className="action" onClick={() => void beginReview(row,true)}>Одобрить</button>
        <button type="button" disabled={busy} className="subtle" onClick={() => void beginReview(row,false)}>Отклонить</button>
      </div>}
    </div>)}
    {decision && <form className="mentor-application-form" key={decision.row.id+decision.approved} onSubmit={review}>
      <strong>{decision.approved ? 'Одобрить' : 'Отклонить'} заявку: {decision.row.display}</strong>
      {decision.approved&&(proof===undefined?<p role="status">Открываем сведения организации…</p>:proof===null?
        <p role="status">Нет данных для проверки. Попросите заявителя обновить заявку.</p>:<>
          <dl><dt>Роль в организации</dt><dd>{proof.position_title}</dd>
            <dt>Рабочая почта</dt><dd>{proof.work_email}</dd>
            {proof.confirm_url&&<><dt>Указанный официальный источник</dt><dd className="break-all">{proof.confirm_url}</dd></>}
          </dl>
          <label className="edu-field">Как проверили организацию
            <select name="method" required defaultValue="">
              <option value="" disabled>Выберите способ проверки</option>
              <option value="official_directory">Официальный справочник организации</option>
              <option value="organization_confirmation">Подтверждение от организации</option>
              <option value="work_email_confirmation">Подтверждено владение рабочей почтой</option>
            </select>
          </label>
          <label className="edu-field">Краткая служебная запись проверки
            <textarea name="verification" minLength={8} maxLength={300} required/>
          </label>
          <p>Запись закрытая. Укажите, что именно подтвердили, без лишних персональных данных.</p>
        </>)}
      <label className="edu-field">Причина решения<textarea name="reason" minLength={8} maxLength={300} required/></label>
      <p>Не указывайте закрытые данные: причину может увидеть заявитель.</p>
      <div className="actions"><button className="action" disabled={busy || (decision.approved&&!proof)}>Сохранить решение</button>
        <button type="button" disabled={busy} onClick={() => {setDecision(undefined);setError('');}}>Отмена</button></div>
    </form>}
    {error && <p role="alert">{error} {!decision && <button type="button" onClick={() => refresh(n=>n+1)}>Повторить</button>}</p>}
    {status && <p role="status">{status}</p>}
    {!applicant&&(page>0 || rows.length===25) && <div className="actions">
      <button disabled={!page || busy} onClick={() => {setDecision(undefined);setPage(page-1);}}>Назад</button>
      <button disabled={rows.length<25 || busy} onClick={() => {setDecision(undefined);setPage(page+1);}}>Далее</button>
    </div>}
  </section>;
}

type ModerationProfile = {id:string;active_mentor?:boolean; achievements?:{id:number;title:string;description?:string;earned_at?:string}[]; certificates?:{course_id:number;course_name:string;percentage:number;completed_at?:string;verified?:boolean}[]; projects?:{id:string;title?:string;role?:string}[];progress?:{course_id:number;title?:string;percentage:number|null;updated_at?:string}[];name:string;handle?:string;bio?:string;interests?:string;verified?:string;avatar?:string;cover?:string};
export function AdminProfilePage() {
  const {id}=useParams();
  return <div className="admin-profile-route"><Link to="/admin/users" className="subtle admin-profile-back"><ArrowLeft size={17}/> К пользователям</Link>
    {id&&uuid.test(id)?<ProfileInspection id={id} key={id}/>:<p role="alert">Некорректный идентификатор профиля.</p>}</div>;
}
const projectRoles:Record<string,string>={owner:'Руководитель',mentor:'Наставник',member:'Участник',moderator:'Модератор',viewer:'Наблюдатель'};
function ProfileInspection({id}:{id:string}) {
  const [profile,setProfile] = useState<ModerationProfile|null>();
  const [images,setImages] = useState<{avatar?:string;cover?:string}>({});
  const [error,setError] = useState('');
  useEffect(() => {
    let active = true;
    const urls = new Set<string>();
    async function load() {
      try {
        const {data,error} = await supabase.rpc('edu_admin_moderation_profile',{subject:id});
        if (!active) return;
        if (error) throw Error('Профиль не удалось открыть. Проверьте доступ администратора.');
        setProfile(data);
        if (!data) return;
        const out: {avatar?:string;cover?:string} = {};
        await Promise.all((['avatar','cover'] as const).map(async kind => {
          const path = data[kind];
          if (path !== 'personal/'+id+'/'+kind+'.webp') return;
          const response = await supabase.storage.from('edu-private').download(path);
          if (!active || response.error || !response.data) return;
          const url = URL.createObjectURL(response.data);
          urls.add(url); out[kind]=url;
        }));
        if (active) setImages(out);
      } catch(e) { if (active) setError(e instanceof Error ? e.message : 'Профиль не удалось открыть.'); }
    }
    void load();
    return () => {active=false;for (const url of urls) URL.revokeObjectURL(url);};
  },[id]);
  if (error) return <p role="alert">{error}</p>;
  if (profile === undefined) return <p role="status">Открываем профиль…</p>;
  if (!profile) return <p>Профиль не найден.</p>;
  return <div className="profile-inspection"><section className="sheet admin-profile-intro">
    {images.cover && <img className="profile-inspection-cover" src={images.cover} alt="Обложка профиля"/>}
    <div className="profile-inspection-person">
      {images.avatar ? <img src={images.avatar} alt="Аватар пользователя"/> : <UserRound aria-hidden="true" size={30}/>}
      <div><p className="admin-profile-kicker">Профиль для модерации</p><h2>{profile.name}</h2><p>{[profile.handle&&"@"+profile.handle,profile.verified,profile.active_mentor&&profile.verified!=="Наставник"&&"Наставник"].filter(Boolean).join(" · ")}</p></div>
    </div>
    <p>ID: <code>{profile.id}</code></p>
    <dl>
      <dt>О себе</dt><dd>{profile.bio || 'Не указано'}</dd>
      <dt>Образовательные интересы</dt><dd>{profile.interests || 'Не указаны'}</dd>
    </dl>
    <p><ShieldCheck size={16} aria-hidden="true"/> Просмотр записан в журнал.</p>
    </section>
    <div className="admin-profile-grid">
      <section className="sheet"><h3><Award size={19}/> Достижения</h3>{profile.achievements?.length?<ul>{profile.achievements.map(item=><li key={item.id}><strong>{item.title}</strong><small>{date(item.earned_at)}</small>{item.description&&<p>{item.description}</p>}</li>)}</ul>:<p>Начисленных достижений нет.</p>}</section>
      <section className="sheet"><h3><FileBadge2 size={19}/> Сертификаты</h3>{profile.certificates?.length?<ul>{profile.certificates.map(item=><li key={item.course_id}><strong>{item.course_name}</strong><small>{item.percentage}% · {date(item.completed_at)} · {item.verified===true?'Подтверждён сервером':'Историческая запись, не подтверждена сервером'}</small></li>)}</ul>:<p>Записей о сертификатах нет.</p>}</section>
      <section className="sheet"><h3><FolderKanban size={19}/> Проекты</h3>{profile.projects?.length?<ul>{profile.projects.map(item=><li key={item.id}><strong>{item.title||'Проект без названия'}</strong><small>{projectRoles[item.role??'']??'Участник'}</small></li>)}</ul>:<p>Участие в проектах не найдено.</p>}</section>
      <section className="sheet"><h3><BookOpen size={19}/> Прогресс обучения</h3>{profile.progress?.length?<ul>{profile.progress.map(item=><li key={item.course_id}><strong>{item.title||'Курс '+item.course_id}</strong><small>{item.percentage==null?'Процент не указан':item.percentage+'%'} · {date(item.updated_at)}</small>{item.percentage!=null&&<progress max={100} value={item.percentage} aria-label={'Прогресс: '+(item.title||item.course_id)}/>}</li>)}</ul>:<p>Прогресс пока не зафиксирован.</p>}</section>
    </div>
  </div>;
}
