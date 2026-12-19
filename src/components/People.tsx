import { useState } from 'react';
import { Link } from 'react-router-dom';
import { call, enabled, normalize, unavailable } from '../lib/connected';
type Person = {
  bio?: string;
  handle: string;
  display: string;
  verified: string;
  mentor?: boolean;
  interests: string;
  messages: boolean;
  invites: boolean;
};
export default function People({
  kind,
  scope,
}: {
  kind: 'mentor' | 'group' | 'project' | 'direct';
  scope?: string;
}) {
  const [role, assign] = useState('member');
  const [query, type] = useState(''),
    [list, set] = useState<Person[]>([]),
    [target, choose] = useState<Person>();
  const [status, notify] = useState(''),
    [busy, wait] = useState(false);
  const [sent, setSent] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    wait(true);
    notify('');
    setSent(false);
    try {
      if (target) {
        await call('invite', { name: target.handle, kind, scope, role });
        notify(kind === 'direct' ? 'Запрос отправлен. Чат откроется после принятия.' : 'Запрос отправлен. Статус доступен в уведомлениях.');
        setSent(true);
        choose(undefined);
        set([]);
        type('');
      } else {
        const found = (await call<Person[]>('search', { name: normalize(query) })).filter((p) =>
          kind === 'mentor'
            ? (p.mentor ?? p.verified === 'Наставник') && p.invites
            : kind === 'direct'
              ? p.messages
              : p.invites,
        );
        set(found);
        if (!found.length) notify('Нет доступных результатов. Проверьте имя и разрешения получателя.');
      }
    } catch (err) {
      notify((err as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <label className="edu-field">
        Юзернейм или имя
        <input
          minLength={3}
          maxLength={70}
          disabled={!enabled || busy}
          value={query}
          placeholder="@username"
          onChange={(e) => {
            type(e.target.value);
            set([]);
            choose(undefined);
            notify('');
            setSent(false);
          }}
        />
      </label>
      {!enabled && <p className="note">{unavailable}</p>}
      {!target ? (
        list.map((p) => (
          <button
            disabled={busy}
            type="button"
            key={p.handle}
            className="line w-full text-left"
            onClick={() => {
              assign('member');
              choose(p);
            }}
          >
            <span>
              <b>{p.display}</b> @{p.handle}
              <br />
              {p.mentor === true && p.verified !== 'Наставник' ? [p.verified,'Наставник'].filter(Boolean).join(' · ') : p.verified} {p.interests}
            </span>
            Выбрать
          </button>
        ))
      ) : (
        <div className="sheet my-4">
          <b>{target.display}</b>
          <p>
            @{target.handle} ·{' '}
            {kind === 'mentor'
              ? 'Наставник'
              : kind === 'direct'
                ? 'Личный диалог'
                : kind === 'group'
                  ? 'Участник'
                  : target.verified}
          </p>
          <p>{target.bio}</p>
          <p>{target.interests}</p>
        </div>
      )}
      {kind === 'project' && target && (
        <label className="edu-field">
          Роль в проекте
          <select value={role} onChange={(e) => assign(e.target.value)}>
            <option value="member">Участник</option>
            {(target.mentor ?? target.verified === 'Наставник') && <option value="mentor">Наставник</option>}
          </select>
        </label>
      )}
      <button disabled={busy || normalize(query).length < 3 || !enabled} className="action">
        {target ? 'Отправить запрос' : 'Найти'}
      </button>
      <p role="status">{status}</p>
      {sent && <Link className="underline" to="/notifications">Посмотреть запросы</Link>}
    </form>
  );
}
