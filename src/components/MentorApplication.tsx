import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { GraduationCap } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { enabled } from '../lib/connected';
import './mentor-access.css';
import MentorWorkspace from './MentorWorkspace';

import { mentorCategories } from '../lib/mentorCategories';


type Application = {
  active: boolean; ready: boolean; school_student: boolean; affiliation?: {position_title:string;work_email:string;confirm_url?:string} | null;
  application: { organization: string; category: keyof typeof mentorCategories; status: 'pending' | 'approved' | 'declined'; reason?: string } | null;
};

export default function MentorApplication({admin=false}:{admin?:boolean}) {
  const location = useLocation();
  const linkedDecision = location.hash === '#mentor-application' ? location.key : '';
  const [data, setData] = useState<Application>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rev, retry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    supabase.rpc('edu_mentor_affiliation_status').then(({ data, error }) => {
      if (!active) return;
      if (error || !data) setError('Не удалось проверить статус заявки.');
      else setData(data);
      setLoading(false);
    });
    return () => { active = false; };
  }, [rev, linkedDecision]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError('');
    try {
      const { data, error } = await supabase.rpc('edu_submit_mentor_affiliation', {
        organization_name: String(form.get('organization') ?? '').trim(),
        applicant_category: String(form.get('category') ?? ''),
        eligibility_confirmed: form.has('eligibility'),
        position_title: String(form.get('position') ?? '').trim(),
        work_email: String(form.get('work-email') ?? '').trim(),
        confirm_url: String(form.get('confirm-url') ?? '').trim(),
      });
      if (error || !data) throw Error('Не удалось отправить заявку. Проверьте данные и повторите.');
      setData(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось отправить заявку.');
    } finally { setSaving(false); }
  }
  const application = data?.application;
  return <section className={data?.active?"mentor-application mentor-application--active":"mentor-application"} id="mentor-application" aria-labelledby="mentor-application-title">
    {data?.active ? <header className="mentor-cabinet-intro">
      <span><GraduationCap size={17} aria-hidden="true"/> Наставничество · доступ подтверждён</span>
      <h2 id="mentor-application-title">Кабинет наставника</h2>
      <p>Помогайте командам: смотрите работы, оставляйте рекомендации и отвечайте на запросы.</p>
      {application && <p className="mentor-cabinet-affiliation">{mentorCategories[application.category]} · {application.organization}</p>}
    </header> : <div className="mentor-application-heading"><GraduationCap size={22} aria-hidden="true"/><h2 id="mentor-application-title">Стать наставником</h2></div>}
    {!data?.active&&<p>Подать заявку могут студенты вузов и колледжей, педагоги и специалисты. Для школьников доступна роль ученика.</p>}
    {!enabled ? <p>Подача заявок пока недоступна.</p> : loading ? <p role="status">Проверяем статус заявки…</p> : null}
    {error && <p role="alert">{error} {!data && <button type="button" className="subtle" onClick={() => { setError(''); setLoading(true); retry(n=>n+1); }}>Повторить</button>}</p>}
    {data?.school_student ? <p role="status">Для учётной записи школьника роль наставника недоступна.</p>
      : data?.active ? <div className="mentor-cabinet-body">
        <span className="sr-only">Наставничество доступно</span>
        <MentorWorkspace/>
        {!data.ready && <p>Чтобы ученики могли отправлять запросы, <Link to="/profile?settings=username">укажите @ник</Link> и <Link to="/profile?settings=invitations">включите приглашения</Link>.</p>}
      </div>
      : application?.status === 'pending' && data?.affiliation ? <div className="mentor-application-status" role="status"><strong>Заявка на рассмотрении</strong><p>{mentorCategories[application.category]} · {application.organization}</p>{admin&&<p>Свою заявку вы не можете одобрить сами. Её должен рассмотреть другой администратор.</p>}</div>
      : data && <form onSubmit={submit} className="mentor-application-form">
        {application?.status === 'declined' && <p className="mentor-application-status" role="status"><strong>Заявку не одобрили.</strong> {application.reason} Можно уточнить сведения и отправить её снова.</p>}
        <p>Укажите место работы или учёбы и почту организации. Администратор проверит принадлежность к организации. Эти сведения не отображаются в открытом профиле. Не прикладывайте документы и не указывайте телефон.</p>
        {application?.status === 'pending'&&!data.affiliation&&<p role="status">Обновите данные: в прежней заявке не было сведений для проверки.</p>}
        {admin&&<p>Свою заявку должен рассмотреть другой администратор.</p>}
        <label className="edu-field">Ваш статус
          <select name="category" defaultValue={application?.category ?? ''} required disabled={saving}>
            <option value="" disabled>Выберите статус</option>
            {Object.entries(mentorCategories).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="edu-field">Организация
          <input name="organization" defaultValue={application?.organization ?? ''} minLength={3} maxLength={160} required disabled={saving} placeholder="Название вуза, колледжа или места работы"/>
        </label>
        <label className="edu-field">Должность или роль в организации
          <input name="position" autoComplete="organization-title" defaultValue={data.affiliation?.position_title??''} minLength={2} maxLength={120} required disabled={saving} placeholder="Например, преподаватель информатики"/>
        </label>
        <label className="edu-field">Рабочая или учебная почта
          <input name="work-email" type="email" defaultValue={data.affiliation?.work_email??''} maxLength={254} required disabled={saving} placeholder="name@organization.ru"/>
        </label>
        <label className="edu-field">Ссылка на официальный источник (необязательно)
          <input name="confirm-url" type="url" maxLength={360} defaultValue={data.affiliation?.confirm_url??''} disabled={saving} placeholder="https://example.org/…"/>
        </label>
        <label className="mentor-application-confirm"><input type="checkbox" name="eligibility" required disabled={saving} /> Я не учусь в школе и подтверждаю указанные сведения.</label>
        <div><button type="submit" className="action" disabled={saving}>{saving ? 'Отправляем…' : 'Подать заявку'}</button></div>
      </form>}
  </section>;
}
