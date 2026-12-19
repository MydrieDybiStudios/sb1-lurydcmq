import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { UserRound } from 'lucide-react';
import { call, enabled, normalize, unavailable } from './connected';
import { myProjects } from './projects';
import '../pages/connected.css';
import '../pages/people-results.css';

type Person = {
  handle: string;
  display: string;
  verified?: string;
  mentor?: boolean;
  interests?: string;
  bio?: string;
  invites: boolean;
  messages: boolean;
};
type Choice = { id: string; title: string; kind: string };
export default function PeopleDirectory({embedded=false}:{embedded?:boolean}) {
  const uid = useOutletContext<string>();
  const [term, type] = useState(''),
    [results, list] = useState<Person[]>([]),
    [person, choose] = useState<Person>();
  const [busy, wait] = useState(false),
    [notice, tell] = useState(''),
    [options, set] = useState<Choice[]>([]);
  const [kind, select] = useState(''),
    [scope, destination] = useState('');
  const [params]=useSearchParams();
  const contact=normalize(params.get('contact') || '');
  useEffect(()=>{
    if (!enabled || !contact) return;
    let live=true;
    type('@'+contact);
    wait(true);
    tell('');
    choose(undefined);
    list([]);
    call<Person[]>('search',{name:contact}).then(rows=>{
      if (!live) return;
      const exact=rows.find(row=>row.handle===contact);
      if(exact) choose(exact);
      else tell('Профиль недоступен.');
    }).catch(()=>{if(live) tell('Не удалось открыть профиль.')})
      .finally(()=>{if(live) wait(false)});
    return ()=>{live=false};
  },[contact]);
  async function find(e: React.FormEvent) {
    e.preventDefault();
    wait(true);
    tell('');
    choose(undefined);
    list([]);
    try {
      const data = await call<Person[]>('search', { name: normalize(term) });
      list(data);
      if (!data.length) tell('Доступных профилей не найдено.');
    } catch (err) {
      tell((err as Error).message);
    } finally {
      wait(false);
    }
  }
  async function prepare(next: string) {
    select(next);
    destination('');
    tell('');
    set([]);
    if (next !== 'group' && next !== 'project') return;
    wait(true);
    try {
      let items: Choice[] = [];
      if (next === 'project') {
        const { data, error } = await myProjects(uid);
        if (error) throw Error('Не удалось загрузить проекты.');
        items = data
          .filter((r) => r.owner_id === uid)
          .map((r) => ({ id: r.id, title: r.title, kind: 'project' }));
      } else
        items = (await call<(Choice & { owner: boolean })[]>('rooms')).filter(
          (r) => r.owner && ['study', 'community', 'group'].includes(r.kind),
        );
      set(items);
      if (!items.length) tell('Нет доступных вариантов для приглашения.');
    } catch (err) {
      tell((err as Error).message);
    } finally {
      wait(false);
    }
  }
  async function send() {
    wait(true);
    try {
      await call('invite', { name: person?.handle, kind, scope: scope || undefined });
      tell('Запрос отправлен. Ответ появится в уведомлениях.');
      select('');
    } catch (err) {
      tell((err as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className={embedded ? "connected edu-people-page edu-people-inline" : "connected edu-people-page"}>
      {!embedded && <div className="panorama">
        <small>Сообщество · Командная работа</small><h1>Поиск участников</h1><p>Найдите человека, откройте профиль или начните разговор.</p>
      </div>}
      <div className="wrap">
        <div className="spread -mt-12">
          <section className="sheet">
            <h2>Найти по имени</h2>
            <form onSubmit={find}>
              <label className="edu-field">
                Имя или @username
                <input
                  disabled={busy || !enabled}
                  value={term}
                  maxLength={70}
                  onChange={(e) => {
                    type(e.target.value);
                    choose(undefined);
                    list([]);
                    tell('');
                  }}
                />
              </label>
              <button disabled={!enabled || busy || normalize(term).length < 3} className="action">
                Найти
              </button>
            </form>
            <p className="note">
              {enabled ? 'Поиск по части имени доступен только с разрешения участника.' : unavailable}
            </p>
            {!!results.length && <ul className="edu-directory-results" aria-label="Результаты поиска">
              {results.map((p) => (
                <li key={p.handle}>
                  <button type="button" disabled={busy} className="edu-directory-result"
                    aria-pressed={person?.handle === p.handle}
                    onClick={() => {
                      choose(p);
                      select('');
                      tell('');
                    }}
                  >
                    <UserRound aria-hidden="true"/>
                    <span><b>{p.display}</b><small>@{p.handle}</small></span>
                    {p.verified && <span className="edu-directory-result__role">{p.verified}</span>}
                  </button>
                </li>
              ))}
            </ul>}
            {!person && <p role="status">{notice}</p>}
          </section>
          {person && (
            <section className="sheet">
              <small>{person.verified}</small>
              <h2>{person.display}</h2>
              <p>@{person.handle}</p>
              <div className="actions">
                <Link to={'/people/' + encodeURIComponent(person.handle)} onClick={(e) => { if (!e.ctrlKey && !e.metaKey) e.currentTarget.closest('dialog')?.close(); }}>Открыть профиль</Link>
                {[
                  ['direct', 'Написать'],
                  ['project', 'Пригласить в проект'],
                  ['group', 'Пригласить в группу'],
                  ['mentor', 'Запросить наставничество'],
                ].map(
                  ([k, title]) =>
                    (k === 'direct'
                      ? person.messages
                      : person.invites && (k !== 'mentor' || (person.mentor ?? person.verified === 'Наставник'))) && (
                      <button
                        key={k}
                        className={kind === k ? 'action' : 'subtle'}
                        disabled={busy}
                        onClick={() => prepare(k)}
                      >
                        {title}
                      </button>
                    ),
                )}
              </div>
              {kind && (
                <div className="mt-5">
                  {['project', 'group'].includes(kind) && (
                    <label className="edu-field">
                      Пригласить как участника
                      <select value={scope} onChange={(e) => destination(e.target.value)}>
                        <option value="">Выберите пространство</option>
                        {options.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.title}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button
                    className="action"
                    disabled={busy || (['group', 'project'].includes(kind) && !scope)}
                    onClick={send}
                  >
                    Отправить запрос
                  </button>
                </div>
              )}
              <p role="status">{notice}</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
