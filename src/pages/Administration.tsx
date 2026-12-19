import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { ShieldCheck, Users, CalendarDays, BookOpen, Flag, ChevronRight, ClipboardList, MessageCircle, GraduationCap, FileCheck2 } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { call, enabled, normalize, valid } from '../lib/connected';
import './connected.css';
import './admin-console.css';
import './cabinet-cards.css';
import CabinetCardHeading from '../components/CabinetCardHeading';
import { ReviewList } from './ReviewsPage';
import { usePendingMentorCount } from '../lib/mentorAdminUpdates';
import { usePendingDefenseCount } from '../components/AdminDefenseReview';
export default function Administration() {
  const [ok, set] = useState<boolean>();
  const mentorPending=usePendingMentorCount(ok===true);
  const defensePending=usePendingDefenseCount(ok===true);
  useEffect(() => {
    const abort = new AbortController();
    const timer = setTimeout(() => {
      abort.abort();
      set(false);
    }, 15000);
    supabase
      .rpc('is_admin')
      .abortSignal(abort.signal)
      .then(({ data, error }) => {
        clearTimeout(timer);
        if (!abort.signal.aborted) set(!error && data === true);
      });
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, []);
  return (
    <main className="connected management admin-console">
      {!ok ? (
        <p role="status" className="p-10">
          {ok === false ? 'Доступ администратора не подтверждён' : 'Проверяем доступ…'}
        </p>
      ) : (
        <>
          <div className="admin-heading admin-console__hero">
            <div className="admin-console__hero-content">
              <div className="band"><ShieldCheck size={19} aria-hidden="true"/><small>Администратор</small></div>
              <h1>Управление платформой</h1>
              <p>Учётные записи, учебные материалы, события и очередь модерации.</p>
            </div>
            <span className="admin-console__access"><ShieldCheck size={16} aria-hidden="true"/> Доступ подтверждён</span>
          </div>
          <div className="wrap admin-console__layout">
            <aside aria-label="Области управления" className="admin-console__side">
              <span>Рабочее пространство</span>
              <nav className="admin-console__nav" aria-label="Панель управления">
                {([
                  ['users', 'Пользователи', 'Поиск и состояние аккаунтов', Users],
                  ['mentor-requests', 'Заявки наставников', 'Проверка и решения', GraduationCap],
                  ['defenses', 'Защита проектов', 'Работы на рассмотрении', FileCheck2],
                  ['competitions', 'Конкурсы и заявки', 'Сезоны, распределение и итоги', ClipboardList],
                  ['courses', 'Курсы', 'Программы и содержание', BookOpen],
                  ['articles', 'Модерация статей', 'Очередь публикаций библиотеки', FileCheck2],
                  ['events', 'Мероприятия', 'Расписание и запись', CalendarDays],
                  ['reports', 'Жалобы', 'Отзывы и переписка', Flag],
                  ['reviews', 'Отзывы', 'Опубликованные и скрытые', MessageCircle],
                  ['audit', 'Журнал', 'Действия администраторов', ClipboardList],
                ] as const).map(([id, title, description, Icon])=>(
                  <NavLink to={'/admin/'+id} key={id}>
                    <Icon size={19} aria-hidden="true"/><span><b>{title}</b><small>{description}</small></span>
                    {id==='mentor-requests'&&typeof mentorPending==='number'&&mentorPending>0 ? <span className="admin-pending-count" aria-label={'Заявок к рассмотрению: '+mentorPending}>{mentorPending>99?'99+':mentorPending}</span> : id==='defenses'&&typeof defensePending==='number'&&defensePending>0 ? <span className="admin-pending-count" aria-label={'Защит к рассмотрению: '+defensePending}>{defensePending>99?'99+':defensePending}</span> : <ChevronRight size={15} className="admin-console__arrow" aria-hidden="true"/>}
                  </NavLink>
                ))}
              </nav>
            </aside>
            <div className="admin-console__section"><Outlet/></div>
          </div>
        </>
      )}
    </main>
  );
}
type Row = { id: string; display: string; handle: string; banned: boolean; self: boolean; verified: string; admin?: boolean };
export function Accounts() {
  const [rows, set] = useState<Row[]>([]),
    [term, type] = useState(''),
    [name, search] = useState(''),
    [page, go] = useState(0),
    [rev, refresh] = useState(0);
  const [target, choose] = useState<Row>(),
    [msg, notify] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState('');
  const modal = useRef<HTMLDialogElement>(null);
  const usernameModal = useRef<HTMLDialogElement>(null);
  const [renameTarget, setRenameTarget] = useState<Row>();
  const [newUsername, setNewUsername] = useState('');
  const [renameError, setRenameError] = useState('');
  const [renaming, setRenaming] = useState(false);
  const grantModal = useRef<HTMLDialogElement>(null);
  const [grantTarget, setGrantTarget] = useState<Row>();
  const [grantError, setGrantError] = useState('');
  const [grantNotice, setGrantNotice] = useState('');
  const [granting, setGranting] = useState(false);
  const [delegationUnavailable, setDelegationUnavailable] = useState(false);
  async function grantAdmin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!grantTarget || granting) return;
    const reason = String(new FormData(e.currentTarget).get('reason') ?? '').trim();
    if (reason.length < 8) { setGrantError('Укажите причину от 8 символов.'); return; }
    setGrantError('');
    setGranting(true);
    try {
      const { data, error } = await supabase.rpc('edu_admin_grant', { subject_id: grantTarget.id, reason_text: reason });
      if (error) throw Error('Не удалось выдать права. Проверьте доступ и попробуйте снова.');
      if (data?.status === 'invalid_target') throw Error('Этот аккаунт недоступен для назначения.');
      if (data?.status === 'invalid_reason') throw Error('Укажите причину от 8 до 400 символов.');
      if (data?.status !== 'granted' && data?.status !== 'already_admin') throw Error('Сервер не подтвердил назначение.');
      setGrantNotice(data.status === 'granted' ? 'Права администратора выданы.' : 'У пользователя уже есть права администратора.');
      grantModal.current?.close();
      refresh((n) => n + 1);
    } catch (err) {
      setGrantError(err instanceof Error ? err.message : 'Не удалось выдать права.');
    } finally {
      setGranting(false);
    }
  }
  async function rename(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const handle = normalize(newUsername);
    if (!renameTarget || !valid(handle) || renaming) return;
    const reason = String(new FormData(e.currentTarget).get('reason') ?? '').trim();
    if (reason.length < 8) { setRenameError('Укажи причину от 8 символов.'); return; }
    setRenaming(true);
    setRenameError('');
    try {
      const { data, error } = await supabase.rpc('edu_admin_set_handle', { subject_id: renameTarget.id, new_handle: handle, reason_text: reason });
      if (error) throw Error('Не удалось изменить ник. Проверьте доступ и подключение.');
      if (data?.failure) throw Error(data.failure);
      if (data?.handle !== handle) throw Error('Сервер не подтвердил изменение ника.');
      usernameModal.current?.close();
      refresh((n) => n + 1);
    } catch (err) {
      setRenameError(err instanceof Error ? err.message : 'Не удалось изменить ник.');
    } finally {
      setRenaming(false);
    }
  }
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    wait(true);
    set([]);
    notify('');
    async function loadAccounts() {
      try {
        const { data, error, status } = await supabase.rpc('edu_admin_accounts', { search_name: name, page_offset: page * 25 });
        const missing = error?.code === 'PGRST202' || (status === 404 && !error?.code);
        if (error && !missing) throw error;
        const accounts = missing
          ? await call<Row[]>('admin', { name, offset: page * 25 })
          : Array.isArray(data) ? data as Row[] : [];
        if (live) {
          setDelegationUnavailable(missing);
          set(accounts);
        }
      } catch {
        if (live) notify('Не удалось загрузить список пользователей.');
      } finally {
        if (live) wait(false);
      }
    }
    void loadAccounts();
    return () => {
      live = false;
    };
  }, [page, name, rev]);
  async function moderate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!target || busy) return;
    const reason = new FormData(e.currentTarget).get('reason');
    wait(true);
    fail('');
    try {
      const { data, error } = await supabase.functions.invoke('moderate', {
        method: 'POST',
        body: { target: target.id, ban: !target.banned, reason },
      });
      if (error?.context?.status===404) {
        fail('Сервис модерации не найден. Статус пользователя не изменён.');
        return;
      }
      if (error || data?.ok !== true) throw Error();
      modal.current?.close();
      refresh((n) => n + 1);
    } catch {
      fail('Действие не подтверждено. Проверьте состояние аккаунта.');
    } finally {
      wait(false);
    }
  }
  return (
    <section className="sheet">
      <div className="admin-account__top"><CabinetCardHeading icon={<Users size={21}/>}>Пользователи</CabinetCardHeading><p>Найдите учётную запись по имени или @username и проверьте её состояние.</p></div>
      <form
        className="admin-account__search"
        onSubmit={(e) => {
          e.preventDefault();
          search(term.trim().replace(/^@/, ''));
          go(0);
          refresh((n) => n + 1);
        }}
      >
        <input
          className="search flex-1 min-w-0"
          maxLength={70}
          aria-label="Поиск пользователей"
          placeholder="Имя или @username"
          disabled={!enabled}
          value={term}
          onChange={(e) => type(e.target.value)}
        />
        <button className="action" disabled={!enabled || busy}>
          Найти
        </button>
      </form>
      {!enabled ? (
        <div className="mt-6 p-6 bg-amber-50 rounded-xl">
          <b>Список и блокировка пока недоступны</b>
          <p>
            Права администратора подтверждены. Для просмотра пользователей подключите защищённый серверный
            модуль управления.
          </p>
        </div>
      ) : (
        <>
          <p className="admin-account__status" role="status">{busy ? 'Загрузка…' : msg || (!rows.length ? 'Нет результатов' : '')}</p>
          {delegationUnavailable && <p className="admin-account__status" role="status">Список доступен. Для назначения администраторов нужно применить обновление базы.</p>}
          {grantNotice && <p className="admin-account__status" role="status">{grantNotice}</p>}
          {rows.map((u) => (
            <div className="line admin-account__row" key={u.id}>
              <span className="admin-account__identity">
                <b>{u.display || 'Без имени'}</b><small>{[u.handle && '@' + u.handle, u.admin ? 'Администратор' : u.verified].filter(Boolean).join(' · ')}</small>
              </span>
              <span className="admin-account__badge" data-banned={u.banned}>{u.banned ? 'Заблокирован' : 'Активен'}</span>
              <Link className="subtle" to={'/admin/users/'+u.id}>Открыть профиль</Link>
              {(u.self || (!u.admin && u.verified !== 'Администратор')) && (
                <button type="button" className="subtle" disabled={busy} onClick={() => {
                  setRenameTarget(u);
                  setNewUsername(u.handle ?? '');
                  setRenameError('');
                  usernameModal.current?.querySelector('form')?.reset();
                  usernameModal.current?.showModal();
                }}>Изменить ник</button>
              )}
              {u.admin === false && !u.self && !u.banned && (
                <button type="button" className="subtle" disabled={busy || granting} onClick={() => {
                  grantModal.current?.querySelector('form')?.reset();
                  setGrantTarget(u);
                  setGrantError('');
                  setGrantNotice('');
                  grantModal.current?.showModal();
                }}>Назначить администратором</button>
              )}
              {(u.display || u.handle) && !u.self && !u.admin && u.verified !== 'Администратор' && (
                <button
                  className="subtle"
                  disabled={busy}
                  onClick={() => {
                    choose(u);
                    fail('');
                    modal.current?.querySelector('form')?.reset();
                    modal.current?.showModal();
                  }}
                >
                  {u.banned ? 'Разблокировать' : 'Заблокировать'}
                </button>
              )}
            </div>
          ))}
          <div className="actions mt-4">
            <button disabled={!page || busy} onClick={() => go(page - 1)}>
              Назад
            </button>
            {page + 1}
            <button disabled={rows.length < 25 || busy} onClick={() => go(page + 1)}>
              Далее
            </button>
          </div>
        </>
      )}
      <dialog
        ref={modal}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <form onSubmit={moderate}>
          <h2>{target?.banned ? 'Снять блокировку' : 'Заблокировать на 24 часа'}?</h2>
          <p>
            {target?.display} {target?.handle && '@' + target.handle}
          </p>
          <label className="edu-field">
            Причина
            <textarea required minLength={8} maxLength={400} name="reason" />
          </label>
          <p role="alert">{error}</p>
          <div className="actions">
            <button disabled={busy} className="action">
              Подтвердить
            </button>
            <button type="button" disabled={busy} onClick={() => modal.current?.close()}>
              Отмена
            </button>
          </div>
        </form>
      </dialog>
      <dialog ref={grantModal} aria-labelledby="grant-admin-title" onCancel={(e) => { if (granting) e.preventDefault(); }}>
        <form onSubmit={grantAdmin}>
          <h2 id="grant-admin-title">Назначить администратором?</h2>
          <p>{grantTarget?.display || 'Пользователь'} {grantTarget?.handle && '@' + grantTarget.handle}</p>
          {grantTarget && <p>ID аккаунта: <span className="break-all">{grantTarget.id}</span></p>}
          <p>Пользователь получит полный доступ к админ-панели и сможет назначать других администраторов. Действие появится в журнале.</p>
          <label className="edu-field">Причина<textarea required minLength={8} maxLength={400} name="reason" /></label>
          <p role="alert">{grantError}</p>
          <div className="actions">
            <button type="submit" className="action" disabled={granting}>{granting ? 'Выдаём права…' : 'Подтвердить назначение'}</button>
            <button type="button" disabled={granting} onClick={() => grantModal.current?.close()}>Отмена</button>
          </div>
        </form>
      </dialog>
      <dialog ref={usernameModal} aria-label="Изменение ника" onCancel={(e) => { if (renaming) e.preventDefault(); }}>
        <form onSubmit={rename}>
          <h2>Изменить ник</h2>
          <p>{renameTarget?.display || 'Пользователь'} {renameTarget?.handle && '@' + renameTarget.handle}</p>
          <label className="edu-field">
            Новый ник
            <span className="edu-handle-input">
              <span aria-hidden="true">@</span>
              <input aria-label="Новый ник" required maxLength={25} autoCapitalize="none" autoComplete="off" spellCheck={false}
                value={newUsername} onChange={(e) => { setRenameError(''); setNewUsername(e.target.value.replace(/^@+/, '').toLowerCase().slice(0, 24)); }} />
            </span>
          </label>
          <label className="edu-field">Причина<textarea required minLength={8} maxLength={400} name="reason" /></label>
          <p role="alert">{renameError}</p>
          <div className="actions">
            <button className="action" disabled={renaming || !valid(normalize(newUsername)) || normalize(newUsername) === renameTarget?.handle}>Сохранить ник</button>
            <button type="button" disabled={renaming} onClick={() => usernameModal.current?.close()}>Отмена</button>
          </div>
        </form>
      </dialog>
    </section>
  );
}

export function Reports() {
  const [rows, list] = useState<{ id: number; handle: string; body: string; created: string }[]>([]);
  const [status, notify] = useState(
    enabled ? 'Загрузка…' : 'Для просмотра жалоб подключите серверный модуль.',
  );
  const [revision, reload] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    call<typeof rows>('flags')
      .then((data) => {
        if (live) {
          list(data);
          notify(data.length ? '' : 'Необработанных жалоб нет.');
        }
      })
      .catch((e) => {
        if (live) notify(e.message);
      });
    return () => {
      live = false;
    };
  }, [revision]);
  return (
    <><ReviewList moderating/><section className="sheet">
      <CabinetCardHeading icon={<Flag size={21}/>}>Жалобы на сообщения</CabinetCardHeading>
      <p role="status">{status}</p>
      {rows.map((r) => (
        <div className="line" key={r.id}>
          <div>
            <b>@{r.handle}</b> · {new Date(r.created).toLocaleString('ru')}
            <p>{r.body}</p>
          </div>
          <button
            className="subtle"
            onClick={async () => {
              if (!confirm('Завершить рассмотрение?')) return;
              try {
                await call('resolve', { id: r.id });
                reload((n) => n + 1);
              } catch {
                notify('Не удалось закрыть жалобу.');
              }
            }}
          >
            Рассмотрено
          </button>
        </div>
      ))}
    </section></>
  );
}


type AuditRow = {id: number; actor: string; target: string | null; action: string; reason: string | null; created: string};
const auditLabels: Record<string,string> = {
  defense_approved:'Допуск проекта к защите',defense_revision:'Проекту нужна доработка',
  defense_scheduled:'Назначение или перенос защиты',defense_assessed:'Опубликована оценка защиты',
  defense_mentor_recommendation:'Рекомендация наставника к защите',
  profile_inspected: 'Просмотр профиля', mentor_approved: 'Наставник одобрен', mentor_declined: 'Заявка наставника отклонена',
  admin_granted: 'Назначение администратора',
  username_changed: 'Смена юзернейма', ban_requested: 'Запрос на блокировку', banned: 'Блокировка',
  unban_requested: 'Запрос на разблокировку', unbanned: 'Разблокировка', failed: 'Действие не выполнено',
  courses_insert: 'Курс добавлен', courses_update: 'Курс изменён', courses_delete: 'Курс удалён',
  events_insert: 'Событие добавлено', events_update: 'Событие изменено', events_delete: 'Событие удалено',
  review_hide: 'Отзыв скрыт', review_hidden: 'Отзыв скрыт', review_restored: 'Отзыв восстановлен',
};
export function AuditLog() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [page, setPage] = useState(0);
  const [rev, setRev] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setBusy(true);
    setError('');
    supabase.rpc('edu_admin_audit',{page_offset:page*25}).then(({data,error})=>{
      if (!live) return;
      setRows(!error && Array.isArray(data) ? data : []);
      setError(error ? 'Журнал не удалось загрузить.' : '');
      setBusy(false);
    });
    return ()=>{live=false};
  },[page,rev]);
  return <section className="sheet">
    <CabinetCardHeading icon={<ClipboardList size={21}/>}>Журнал администраторов</CabinetCardHeading>
    <p>Изменения ников, модерация, правки курсов и мероприятий. Записи только для чтения.</p>
    <button type="button" className="subtle" onClick={()=>setRev(x=>x+1)} disabled={busy}>Обновить</button>
    {busy ? <p role="status">Загружаем журнал…</p> : error ? <p role="alert">{error}</p> : !rows.length ? <p>Записей пока нет.</p> :
      <ol className="admin-audit-list">{rows.map(entry=><li className="line" key={entry.id}>
        <div><strong>{auditLabels[entry.action] || entry.action}</strong><p>{entry.actor}{entry.target ? ' → ' + entry.target : ''}</p>
        {entry.reason && <p>{entry.reason}</p>}</div><time dateTime={entry.created}>{new Date(entry.created).toLocaleString('ru-RU')}</time>
      </li>)}</ol>}
    <div className="actions"><button type="button" disabled={!page || busy} onClick={()=>setPage(x=>x-1)}>Назад</button>
      <button type="button" disabled={rows.length<25 || busy} onClick={()=>setPage(x=>x+1)}>Далее</button></div>
  </section>
}
