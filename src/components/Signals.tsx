import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Bell, CheckCheck, GraduationCap, MessageCircle, X } from 'lucide-react';
import { call, enabled } from '../lib/connected';
import { supabase } from '../lib/supabaseClient';
type SignalNote = { id: number; title: string; link: string; seen: boolean };
type SignalBox = { notes: SignalNote[] };
export default function Signals({ id, recent = false }: { id: string; recent?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [notes, setNotes] = useState<SignalNote[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const notesRevision = useRef(0);
  const countsRevision = useRef(0);
  const invalidateLoads = useCallback(() => {
    ++notesRevision.current;
    ++countsRevision.current;
  }, []);
  const loadNotes = useCallback(async (background = false) => {
    if (!enabled || !dialog.current?.open) return;
    const revision = ++notesRevision.current;
    if (!background) setLoading(true);
    try {
      const box = await call<SignalBox>('inbox');
      if (revision !== notesRevision.current || !dialog.current?.open) return;
      setNotes(box.notes);
      setError('');
    } catch {
      if (revision === notesRevision.current && dialog.current?.open) setError('Не удалось загрузить уведомления.');
    } finally {
      if (revision === notesRevision.current) setLoading(false);
    }
  }, []);
  const loadCounts = useCallback(async () => {
    if (!enabled) return;
    const revision = ++countsRevision.current;
    try {
      const values = await call<{ notes: number; messages: number }>('counts');
      if (revision === countsRevision.current) set(values);
    } catch { /* Keep the last successful counters until the next refresh. */ }
  }, []);
  async function markSeen(noteId: number | 'all') {
    if (busy || !enabled) return;
    setBusy(true);
    try {
      await call('seen', { id: noteId });
      ++notesRevision.current;
      setLoading(false);
      setNotes(previous => previous.map(note => noteId === 'all' || note.id === noteId ? { ...note, seen: true } : note));
      void loadCounts();
      void loadNotes(true);
    } catch {
      setError('Не удалось отметить уведомление прочитанным.');
    } finally {
      setBusy(false);
    }
  }
  const [counts, set] = useState({ notes: 0, messages: 0 });
  async function dismiss(noteId?: number) {
    if (busy || !enabled) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('edu_dismiss_notification', { note_id: noteId ?? null });
      if (error) throw error;
      ++notesRevision.current;
      setLoading(false);
      setNotes(previous => previous.filter(note => noteId === undefined ? !note.seen : note.id !== noteId));
      void loadCounts();
      void loadNotes(true);
    } catch { setError('Не удалось убрать уведомление.'); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      if (!live) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        void loadCounts();
        void loadNotes(true);
      }, 120);
    };
    const channel = supabase
      .channel('signals:' + id)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'edu_updates', filter: 'uid=eq.' + id },
        update,
      )
      .on('system', {}, ({ extension, status }) => {
        if (extension === 'postgres_changes' && status === 'ok' && live) update();
      })
      .subscribe();
    update();
    window.addEventListener('focus', update);
    const poll = setInterval(() => { if (dialog.current?.open && !document.hidden) update(); }, 30000);
    return () => {
      live = false;
      clearTimeout(timer);
      clearInterval(poll);
      invalidateLoads();
      window.removeEventListener('focus', update);
      void supabase.removeChannel(channel);
    };
  }, [id, loadCounts, loadNotes, invalidateLoads]);
  return (
    <div
      className={
        'flex items-center gap-4 ' + (recent ? 'flex-wrap p-5 my-6 rounded-2xl bg-gray-900 text-white' : '')
      }
    >
      <NavLink className="flex items-center gap-1" to="/chats" aria-label={'Чаты, непрочитанных ' + counts.messages}>
        <MessageCircle size={19} />
        <span className="edu-chat-label">Чаты</span> {counts.messages>0&&<span className="rounded-full bg-amber-300 px-1 text-xs text-slate-900">{counts.messages}</span>}
      </NavLink>
      <button type="button" className="flex items-center gap-1"
        aria-haspopup="dialog" aria-controls={titleId + '-dialog'}
        aria-label={'Уведомления, непрочитанных ' + counts.notes}
        onClick={event => {
          const panel = dialog.current;
          if (!panel || panel.open) return;
          const anchor = event.currentTarget.getBoundingClientRect();
          panel.style.setProperty('--notice-top', Math.max(12, Math.min(anchor.bottom + 9, window.innerHeight - 220))+'px');
          panel.style.setProperty('--notice-right', Math.max(12, window.innerWidth - anchor.right)+'px');
          panel.showModal();
          void loadNotes();
        }}>
        <Bell size={19} /><span className="edu-bell-label">Уведомления</span>
        {counts.notes>0&&<span className="rounded-full bg-amber-300 px-1 text-xs text-slate-900">{counts.notes}</span>}
      </button>
      <dialog ref={dialog} id={titleId + '-dialog'} className="edu-notice-popup" aria-labelledby={titleId}
        onClose={() => { if (!dialog.current?.open) { ++notesRevision.current; setLoading(false); } }}
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <div className="edu-notice-content">
          <header>
            <div className="edu-notice-heading"><span className="edu-notice-icon"><Bell size={21} aria-hidden="true" /></span><div>
              <h2 id={titleId}>Уведомления</h2><p>{counts.notes ? 'Непрочитанных: ' + counts.notes : 'События твоего кабинета'}</p>
            </div></div>
            <button type="button" autoFocus aria-label="Закрыть уведомления" onClick={() => dialog.current?.close()}><X size={20} aria-hidden="true" /></button>
          </header>
          {!enabled && <p>Уведомления появятся после подключения сервера.</p>}
          {loading && <p role="status">Загружаем уведомления…</p>}
          {error && <p role="alert">{error} <button type="button" onClick={() => void loadNotes()}>Повторить</button></p>}
          {enabled && !loading && !error && !notes.length && <p>Новых событий пока нет.</p>}
          {notes.some(note => !note.seen) && <button type="button" className="edu-notice-read" disabled={busy} onClick={() => void markSeen('all')}><CheckCheck size={17} aria-hidden="true" />Прочитать всё</button>}
          {notes.some(note => note.seen) && <button type="button" className="edu-notice-read" disabled={busy} onClick={() => void dismiss()}>Очистить прочитанные</button>}
          <ul>{notes.slice(0, 10).map(note => (
            <li key={note.id} className="edu-notice-popup-row">
              <Link to={note.link} className={note.seen ? '' : 'edu-notice-unread'}
                onClick={() => { if (!note.seen) void markSeen(note.id); dialog.current?.close(); }}>{note.title}</Link>
              <button type="button" aria-label="Убрать уведомление" title="Убрать уведомление" disabled={busy} onClick={() => void dismiss(note.id)}><X size={16} aria-hidden="true"/></button>
            </li>
          ))}</ul>
          <Link className="edu-notice-all" to="/notifications" onClick={() => dialog.current?.close()}>Все уведомления </Link>
        </div>
      </dialog>
      {recent && (
        <>
          <Link className="flex items-center gap-1" to="/mentors"><GraduationCap size={19} aria-hidden="true" />Наставничество</Link>
        </>
      )}
    </div>
  );
}
