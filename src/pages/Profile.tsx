import {ProjectCoverImage} from '../components/ProjectCoverMedia';
import { upload, fetchPersonalMedia, media } from '../lib/media';
import { useCallback, useEffect, useState, useRef } from 'react';
import { Link, useLocation, useOutletContext, useSearchParams } from 'react-router-dom';
import { Settings, Pencil, UserRound, Award, Download, GraduationCap, FolderKanban, BadgeCheck, ChevronRight, FileText, BookOpen, ArrowRight } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { downloadCourseCertificate } from '../lib/courseCertificates';
import { fetchCertificates, getIssuedCertificate, type LearningCertificate } from '../lib/assessment';
import { myProjects, Project } from '../lib/projects';
import {usePrograms} from '../lib/programs';
import { enabled, call, defaults, normalize, valid } from '../lib/connected';
import './connected.css';
import CabinetCardHeading from '../components/CabinetCardHeading';
import CompetitionXP from '../components/CompetitionXP';
import './portfolio.css';
import './cabinet-cards.css';

const tabs = ['Обзор', 'Обучение', 'Проекты', 'Достижения', 'Сертификаты', 'История XP'];
const tabKeys = ['overview', 'learning', 'projects', 'achievements', 'certificates', 'xp'];
type RecordScore = { course_id: string; percentage: number };
type Badge = { achievement_id: number; earned_at: string; achievements: { title: string; description: string } };
const initial = {
  first_name: '',
  last_name: '',
  avatar_url: '',
  class_num: 1,
  class_range: '1-8',
  ...defaults,
};
export default function Profile() {
  const {courses}=usePrograms();
  const id = useOutletContext<string>();
  const [profile, set] = useState(initial),
    [draft, edit] = useState(initial);
  const [admin, role] = useState(false),
    [busy, wait] = useState(true),
    [saving, save] = useState(false);
  const [projects, list] = useState<Project[]>([]),
    [scores, learn] = useState<RecordScore[]>([]),
    [certs, certify] = useState<LearningCertificate[]>([]),
    [badges, award] = useState<Badge[]>([]);
  const location = useLocation();
  const [profileParams, setProfileParams] = useSearchParams();
  const tab = Math.max(0, tabKeys.indexOf(profileParams.get('tab') ?? 'overview'));
  const linkedAchievement = tab === 3 ? profileParams.get('achievement') : null;
  const settingsHint = profileParams.get('settings');
  const [settings, privateMode] = useState(false),
    [message, notify] = useState(''),
    [errors, fail] = useState<string[]>([]);
  const modal = useRef<HTMLDialogElement>(null);
  const lastDeepLink = useRef('');
  const openedSettingsHint = useRef('');
  const settingsButton = useRef<HTMLButtonElement>(null);
  const invitationCheckbox = useRef<HTMLInputElement>(null);
  const handleInput = useRef<HTMLInputElement>(null);
  function select(next: number) {
    const updated = new URLSearchParams(profileParams);
    if (next === 0) updated.delete('tab');
    else updated.set('tab', tabKeys[next]);
    updated.delete('achievement');
    setProfileParams(updated,{replace:true});
  }
  useEffect(() => {
    if (!linkedAchievement || busy) { if (!linkedAchievement) lastDeepLink.current = ''; return; }
    const key = location.key + ':' + linkedAchievement;
    if (lastDeepLink.current === key) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById('achievement-' + linkedAchievement) ?? document.getElementById('portfolio-awards-heading');
      if (!target) return;
      lastDeepLink.current = key;
      if (!document.querySelector('dialog[open]')) target.focus({preventScroll:true});
      target.scrollIntoView({block:'center',behavior:'instant'});
    });
    return () => cancelAnimationFrame(frame);
  }, [linkedAchievement, busy, badges, location.key]);
  const [certificateBusy, downloading] = useState('');
  const [checked, setChecked] = useState<{ name: string; status: 'free' | 'taken' | 'error' }>();
  const [urls, images] = useState<Record<string, string>>({});
  const [files, choose] = useState<Record<string, File>>({});
  const [version, bump] = useState(0);
  useEffect(() => {
    if (!media) return;
    let live = true;
    const paths: string[] = [];
    for (const key of ['avatar', 'cover'] as const)
      fetchPersonalMedia(id, key)
        .then((url) => {
          if (!url) return;
          if (!live) {
            URL.revokeObjectURL(url);
            return;
          }
          paths.push(url);
          images((old) => ({ ...old, [key]: url }));
        })
        .catch(() => {});
    return () => {
      live = false;
      paths.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [id, version]);
  const name = normalize(draft.handle);
  const oldName = normalize(profile.handle);
  const changedName = enabled && !!name && name !== oldName;
  const nameReady = !changedName || (checked?.name === name && checked.status === 'free');
  const nameStatus = !enabled || !name ? ''
    : name === oldName ? 'Твой текущий ник'
    : !valid(name) ? 'Неверный формат'
    : checked?.name !== name ? 'Проверяем…'
    : { free: 'Свободен', taken: 'Занят', error: 'Не удалось проверить. Измени ввод, чтобы повторить.' }[checked.status];
  useEffect(() => {
    let live = true;
    async function load() {
      const [p, a, b, c, d, e, x] = await Promise.all([
        supabase
          .from('profiles')
          .select('first_name,last_name,class_num,class_range,avatar_url')
          .eq('id', id)
          .maybeSingle(),
        supabase.rpc('is_admin'),
        myProjects(id),
        supabase.from('progress').select('course_id,percentage').eq('user_id', id),
        fetchCertificates(),
        supabase
          .from('user_achievements')
          .select('achievement_id,earned_at,achievements(title,description)')
          .eq('user_id', id)
          .order('earned_at', { ascending: false }),
        enabled ? call<typeof defaults>('self').catch(() => null) : defaults,
      ]);
      if (!live) return;
      fail(
        [
          p.error && 'Профиль',
          a.error && 'Роль',
          b.error && 'Проекты',
          c.error && 'Обучение',
          d.error && 'Сертификаты',
          e.error && 'Достижения',
          !x && 'Настройки',
        ].filter(Boolean) as string[],
      );
      set({
        ...initial,
        ...Object.fromEntries(Object.entries(p.data ?? {}).filter(([, v]) => v != null)),
        ...x,
      });
      role(a.data === true);
      list(b.data ?? []);
      learn(c.data ?? []);
      certify(Array.isArray(d.data) ? d.data as LearningCertificate[] : []);
      award((e.data ?? []) as unknown as Badge[]);
      wait(false);
    }
    load().catch(() => {
      if (live) {
        fail(['Профиль']);
        wait(false);
      }
    });
    return () => {
      live = false;
    };
  }, [id]);
  useEffect(() => {
    if (!changedName || !valid(name)) return;
    let live = true;
    const timer = setTimeout(() => {
      call<boolean>('available', { name })
        .then((ok) => { if (live) setChecked({ name, status: ok ? 'free' : 'taken' }); })
        .catch(() => { if (live) setChecked({ name, status: 'error' }); });
    }, 1000);
    return () => { live = false; clearTimeout(timer); };
  }, [changedName, name]);
  const open = useCallback((mode: boolean) => {
    modal.current?.querySelectorAll<HTMLInputElement>('input[type=file]').forEach((el) => (el.value = ''));
    choose({});
    setChecked(undefined);
    edit(profile);
    notify('');
    privateMode(mode);
    if (modal.current && !modal.current.open) modal.current.showModal();
  }, [profile]);
  useEffect(() => {
    if (settingsHint !== 'invitations' && settingsHint !== 'username' && settingsHint !== 'directory') { openedSettingsHint.current = ''; return; }
    if (busy) return;
    const key = location.key + ':' + settingsHint;
    if (openedSettingsHint.current === key) return;
    openedSettingsHint.current = key;
    open(settingsHint !== 'username');
  }, [busy, settingsHint, open, location.key]);
  useEffect(() => {
    if (busy || !modal.current?.open) return;
    if (settingsHint === 'invitations' && settings) invitationCheckbox.current?.focus();
    if (settingsHint === 'username' && !settings) handleInput.current?.focus();
    if (settingsHint === 'directory' && settings) modal.current?.querySelector<HTMLInputElement>('#edu-profile-discover')?.focus();
  }, [busy, settingsHint, settings, location.key]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!nameReady || saving) return;
    save(true);
    notify('');
    try {
      const { first_name, last_name, class_num, class_range } = draft;
      const base = { first_name: first_name.trim(), last_name: last_name.trim(), class_num, class_range };
      if (enabled) {
        await call('save', {
          ...base,
          handle: name,
          bio: draft.bio,
          interests: draft.interests,
          discover: draft.discover,
          share_profile: draft.share_profile,
          messages: draft.messages,
          invites: draft.invites,
          alerts: draft.alerts,
        });
      } else {
        const { error } = await supabase
          .from('profiles')
          .upsert({ id, ...base, updated_at: new Date().toISOString() }, { onConflict: 'id' })
          .select('id')
          .single();
        if (error) throw Error('Не удалось сохранить профиль.');
      }
      if (media) {
        for (const k of ['avatar', 'cover'] as const)
          if (files[k])
            try {
              await upload(files[k], id, k);
              if (k === 'avatar') window.dispatchEvent(new Event('edu-avatar-changed'));
            } catch {
              notify('Поля сохранены, но не удалось обновить фото. Повторите загрузку.');
              set({ ...draft, ...base, handle: name });
              bump((v) => v + 1);
              return;
            }
        bump((v) => v + 1);
      }
      set({ ...draft, ...base, handle: name });
      modal.current?.close();
      notify('Изменения сохранены');
    } catch (err) {
      notify((err as Error).message);
    } finally {
      save(false);
    }
  }
  const [avatarFailed, markAvatarFailed] = useState('');
  const avatar = urls.avatar || (profile.avatar_url?.startsWith('https://') ? profile.avatar_url : '');
  const full = [profile.first_name, profile.last_name].filter(Boolean).join(' ');
  const locked = errors.includes('Профиль') || errors.includes('Настройки');
  const projectBlock = (
    <section className="sheet portfolio-block cabinet-action-card study-showcase">
      <CabinetCardHeading icon={<FolderKanban size={21}/>}>Мои проекты</CabinetCardHeading>
      {projects.map((p) => (
        <Link className="featured-project portfolio-project-compact" key={p.id} to={'/projects/' + p.id}>
          <ProjectCoverImage id={p.id}/>
          <div><b>{p.title}</b><p>{p.owner_id === id ? 'Руководитель' : 'Участник'}</p></div>
        </Link>
      ))}
      {!projects.length && !errors.includes('Проекты') && <p>Проектов пока нет.</p>}
      <footer><Link to="/projects">Все проекты <ArrowRight size={17} aria-hidden="true"/></Link></footer>
    </section>
  );
  const awards = (
    <section className="sheet portfolio-block portfolio-awards" id="portfolio-awards-heading" tabIndex={-1} aria-label="Достижения">
      <CabinetCardHeading icon={<Award size={21}/>}>Достижения</CabinetCardHeading>
      <div className="portfolio-award-list">
      {badges.map(
        (b, i) =>
          b.achievements && (
            <div className={'portfolio-award' + (String(b.achievement_id) === linkedAchievement ? ' edu-linked-award' : '')} id={'achievement-' + b.achievement_id}
              tabIndex={String(b.achievement_id) === linkedAchievement ? -1 : undefined} aria-label={b.achievements?.title} key={i}>
              <span className="portfolio-award-icon"><Award size={23} aria-hidden="true" /></span>
              <div>
                <b>{b.achievements.title}</b>
                <p>{b.achievements.description}</p>
              </div>
              <time>{new Date(b.earned_at).toLocaleDateString('ru')}</time>
            </div>
          ),
      )}
      {!badges.length && !errors.includes('Достижения') && <p>Здесь появятся полученные награды.</p>}
    </div>
    </section>
  );
  return (
    <main className="connected portfolio portfolio-personal">
      <div className="wrap">
        {busy ? (
          <p className="portfolio-loading" role="status">Загружаем портфолио…</p>
        ) : (
          <>
            <header className="portfolio-hero" style={urls.cover ? {backgroundImage:'linear-gradient(90deg,#fffdf8 0%,#fffdf8 44%,#fffdf8ed 65%,#fffdf898 100%),url('+urls.cover+')'} : undefined}>
              <div className="portfolio-hero-content">
                <p className="portfolio-eyebrow"><BookOpen size={16} aria-hidden="true"/> Личный профиль</p>
                <div className="portfolio-id">
                  {avatar && avatarFailed!==avatar ? (
                    <img className="portfolio-avatar" src={avatar} alt="" referrerPolicy="no-referrer" onError={()=>markAvatarFailed(avatar)}/>
                  ) : (
                    <div className="portfolio-avatar" aria-hidden="true">{[profile.first_name,profile.last_name].map(word=>word.trim()[0]||'').join('').toUpperCase() || <UserRound size={40}/>}</div>
                  )}
                  <div>
                    <div className="portfolio-role">{admin ? 'Администратор' : profile.verified || 'Личный профиль'}</div>
                    <h1>{full || 'Мой профиль'}</h1>
                    {profile.handle ? <span className="edu-profile-handle">@{profile.handle}</span> :
                      enabled ? <button className="portfolio-handle-link" disabled={locked} onClick={()=>open(false)}>Выбрать юзернейм <ArrowRight size={15}/></button> :
                      <span className="edu-profile-handle">Юзернейм пока не задан</span>}
                  </div>
                </div>
              </div>
              <div className="portfolio-account">
              <div className="portfolio-hero-actions">
                <button className="action" disabled={locked} onClick={()=>open(false)}><Pencil size={17}/>Редактировать профиль</button>
                <button ref={settingsButton} className="subtle" disabled={locked} aria-label="Настройки аккаунта" onClick={()=>open(true)}><Settings size={19}/></button>
                {admin && <Link className="subtle" to="/admin/users">Управление <ChevronRight size={17}/></Link>}
              </div></div>
            </header>
            {tab===0 && <section className="portfolio-next" aria-labelledby="portfolio-next-title">
              <span className="portfolio-next__mark"><GraduationCap size={23} aria-hidden="true"/></span>
              <div><h2 id="portfolio-next-title">Продолжить обучение</h2><p>Откройте свои курсы и материалы в кабинете.</p></div>
              <Link to="/cabinet#courses">К моим курсам <ArrowRight size={17} aria-hidden="true"/></Link>
            </section>}
            {tab===0 && id && !locked && <CompetitionXP key={id} overview/>}
            <nav className="tabs portfolio-tabs" aria-label="Портфолио">
              {tabs.map((t, i) => (
                <button key={t} aria-current={tab === i || undefined} onClick={() => select(i)}>
                  {t}
                </button>
              ))}
            </nav>
            {!!errors.length && <p role="alert">Не удалось загрузить — {errors.join(', ')}</p>}
            {message && !modal.current?.open && <p role="status">{message}</p>}
            {tab === 0 ? (
              <div className="portfolio-overview">
                <div className="portfolio-grid">
                  <div>{projectBlock}{awards}</div>
                  <aside className="portfolio-sidebar">
                    <section className="sheet portfolio-block">
                      <div className="portfolio-section-title"><span><UserRound size={21}/></span><div><h2>О себе</h2></div></div>
                      <p>{profile.bio || 'Описание пока не заполнено.'}</p>
                      <h3>Образовательные интересы</h3>
                      <p>{profile.interests || 'Интересы пока не указаны.'}</p>
                    </section>
                  </aside>
                </div>
              </div>
            ) : tab === 2 ? (
              projectBlock
            ) : tab === 3 ? (
              awards
            ) : tab === 5 ? (
              id && !locked ? <CompetitionXP key={id} showHistory/> : null
            ) : (
              <section className="sheet portfolio-block">
                <div className="portfolio-section-title"><span>{tab===4?<FileText size={21}/>:<GraduationCap size={21}/>}</span><div><small>{tab===4?'Документы':'Учебная история'}</small><h2>{tabs[tab]}</h2></div></div>
                {tab === 4 ? <>
                  <p>Для проверенных сервером результатов доступен PDF. Старые результаты оставлены в истории.</p>
                  {certs.map(r => {
                    const course = r.course_name || courses.find(c => String(c.id) === String(r.course_id))?.title || 'Курс';
                    return <div key={r.course_id} className="portfolio-certificate">
                      <span className="portfolio-certificate-icon"><BadgeCheck size={23} aria-hidden="true"/></span>
                      <div><strong>{course}</strong><p className="note">{Number.isFinite(Date.parse(r.completed_at)) ? new Date(r.completed_at).toLocaleDateString('ru-RU') : 'Дата не указана'} · {r.percentage}%</p></div>
                      {!r.certificate_id ? <small className="note">Историческая запись, не подтверждена сервером</small> : <button type="button" className="subtle" disabled={!!certificateBusy} onClick={async () => {
                        downloading(String(r.course_id)); notify('');
                        try {
                          const record=await getIssuedCertificate(r.course_id);
                          await downloadCourseCertificate(id, r.course_id, record.holder_name||'Участник',record.course_name,record);
                        }
                        catch (error) { notify(error instanceof Error ? error.message : 'Не удалось скачать сертификат.'); }
                        finally { downloading(''); }
                      }}><Download size={17} aria-hidden="true" />{certificateBusy === String(r.course_id) ? 'Готовим файл…' : 'Скачать PDF'}</button>}
                    </div>;
                  })}
                </> : scores.map((r, i) => (
                  <div key={i} className="portfolio-score"><div><strong>{courses.find((c) => String(c.id) === String(r.course_id))?.title || 'Курс'}</strong><b>{r.percentage}%</b></div><progress aria-label="Прогресс курса" max={100} value={r.percentage}/>
                  </div>
                ))}
                {!(tab === 1 ? scores : certs).length && !errors.includes(tabs[tab]) && (
                  <p>Записей пока нет.</p>
                )}
              </section>
            )}
          </>
        )}
      </div>
      <dialog
        ref={modal} className="edu-profile-edit"
        aria-labelledby="portfolio-settings-title"
        onClose={() => {
          if (settingsHint !== 'invitations' && settingsHint !== 'username' && settingsHint !== 'directory') return;
          const updated = new URLSearchParams(profileParams);
          updated.delete('settings');
          setProfileParams(updated,{replace:true});
          settingsButton.current?.focus();
        }}
        onCancel={(e) => {
          if (saving) e.preventDefault();
        }}
      >
        <form onSubmit={submit}>
          <p className="edu-profile-edit-kicker">Личный кабинет · Профиль</p>
          <h2 id="portfolio-settings-title">{settings ? 'Настройки аккаунта' : 'Редактирование профиля'}</h2>
          {settings ? (
            <>
              <label className="edu-field">
                Класс
                <select
                  value={draft.class_num}
                  onChange={(e) =>
                    edit({
                      ...draft,
                      class_num: +e.target.value,
                      class_range: +e.target.value > 8 ? '8-11' : '1-8',
                    })
                  }
                >
                  {Array.from({ length: 11 }, (_, i) => (
                    <option key={i}>{i + 1}</option>
                  ))}
                </select>
              </label>
              {(['discover', 'share_profile', 'messages', 'invites', 'alerts'] as const).map((k, i) => (
                <label key={k} className="edu-field">
                  <input
                    type="checkbox" id={k==='discover'?'edu-profile-discover':undefined}
                    ref={k === 'invites' ? invitationCheckbox : undefined}
                    disabled={!enabled}
                    checked={draft[k]}
                    onChange={(e) => edit({ ...draft, [k]: e.target.checked })}
                  />{' '}
                  {
                    [
                      'Разрешить частичный поиск по имени и юзернейму',
                      'Показывать участникам мои фото, описание и сводку обучения',
                      'Принимать запросы на общение',
                      'Принимать приглашения и запросы наставничества',
                      'Уведомлять о сообщениях',
                    ][i]
                  }
                </label>
              ))}
            </>
          ) : (
            <>
              <p className="edu-profile-edit-help">Имя, юзернейм и то, что вы хотите рассказать о себе.</p>
              {(['first_name', 'last_name', 'handle', 'bio', 'interests'] as const).map((k, i) => (
                <label key={k} className="edu-field">
                  {['Имя', 'Фамилия', 'Юзернейм', 'О себе', 'Образовательные интересы'][i]}
                  {k === 'handle' ? (
                    <>
                      <span className="edu-handle-input">
                        <span aria-hidden="true">@</span>
                        <input
                          ref={handleInput} aria-label="Юзернейм"
                          aria-describedby="edu-handle-rule edu-handle-status"
                          autoCapitalize="none"
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="username"
                          disabled={!enabled}
                          maxLength={25}
                          value={draft.handle ?? ''}
                          onChange={(e) => {
                            const next = e.target.value.replace(/^@+/, '').toLowerCase().slice(0, 24);
                            if (normalize(next) !== name) setChecked(undefined);
                            edit({ ...draft, handle: next });
                          }}
                        />
                      </span>
                      <span id="edu-handle-rule">3–24 латинских буквы, цифры или _</span>
                      <span id="edu-handle-status" role="status" aria-live="polite">{nameStatus}</span>
                    </>
                  ) : (
                    <input
                      disabled={i > 2 && !enabled}
                      required={i === 0}
                      maxLength={i > 2 ? 400 : 70}
                      value={draft[k] ?? ''}
                      onChange={(e) => edit({ ...draft, [k]: e.target.value })}
                    />
                  )}
                </label>
              ))}
              {media ? (
                ['avatar', 'cover'].map((k) => (
                  <label key={k} className="edu-field">
                    {k === 'avatar' ? 'Аватар' : 'Обложка'} · до 8 МБ
                    <input
                      type="file"
                      accept="image/webp,image/png,image/jpeg"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) choose({ ...files, [k]: file });
                      }}
                    />
                  </label>
                ))
              ) : (
                <p className="note">Загрузка фото и обложки отключена до проверки прав хранилища.</p>
              )}
            </>
          )}
          {!enabled && (
            <p className="note">
              Для расширенных настроек и юзернейма требуется подключение серверного модуля.
            </p>
          )}
          <p role="status">{message}</p>
          <div className="actions">
            <button
              className="action"
              disabled={saving || !nameReady}
            >
              Сохранить
            </button>
            <button
              type="button"
              className="subtle"
              disabled={saving}
              onClick={() => {
                notify('');
                modal.current?.close();
              }}
            >
              Отмена
            </button>
          </div>
        </form>
      </dialog>
    </main>
  );
}
