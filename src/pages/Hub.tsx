import SectionIntro from '../components/SectionIntro';
import CommunicationNav from '../components/CommunicationNav';
import { upload, fetchMedia, media } from '../lib/media';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useOutletContext, useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import { MessageSquarePlus, Send, ArrowLeft, Users } from 'lucide-react';
import SupportChat from '../components/SupportChat';
import People from '../components/People';
import MentorApplication from '../components/MentorApplication';
import { call, enabled, unavailable } from '../lib/connected';
import { myProjects, Project } from '../lib/projects';
import { supabase } from '../lib/supabaseClient';
import './connected.css';
import './thread.css';
import './chat-actions.css';
import { Pencil, Trash2, Flag, Ban, Pin, Bell, BellOff, PinOff, ChevronRight, Search, FolderKanban, GraduationCap, MessageCircle, MessagesSquare, Paperclip, Reply, Heart, UserRound, PanelRight, X, Headset } from 'lucide-react';

type Room = {
  moderator: boolean;
  avatar?: string;
  avatar_path?: string;
  handle?: string;
  preview?: string;
  sent?: string;
  pinned_text: string;
  id: string;
  title: string;
  kind: string;
  about: string;
  rules: string;
  owner: boolean;
  pinned: boolean;
  muted: boolean;
  unread: number;
};
type Note = { id: number; title: string; link: string; seen: boolean; created?: string };
type RequestItem = {
  project?: string;
  room?: string;
  member_role: string;
  id: string;
  kind: string;
  handle: string;
  outgoing: boolean;
  status: string;
  title: string;
};
type Box = { unread?: number; notes: Note[]; requests: RequestItem[] };
const names: Record<string, string> = {
  group: 'Группа',
  project: 'Проект',
  community: 'Сообщество',
  study: 'Учебная группа',
  mentor: 'Наставничество',
  direct: 'Личный диалог',
  pending: 'Ожидает ответа',
  accepted: 'Принято',
  declined: 'Отклонено',
  revoked: 'Отозвано',
  expired: 'Истекло',
};
export default function Hub() {
  const user = useOutletContext<string>();
  const location = useLocation();
  const navigate=useNavigate();
  const path = location.pathname;
  const mentor = path === '/mentors',
    inbox = path === '/notifications';
  const [params, route] = useSearchParams();
  const [projects, set] = useState<Project[]>([]),
    [rooms, list] = useState<Room[]>([]),
    [box, load] = useState<Box>({ notes: [], requests: [] });
  const [error, fail] = useState(''),
    [projectError, warn] = useState(''),
    [query, type] = useState(''),
    [rev, pulse] = useState(0),
    [busy, wait] = useState(false);
  const [mode, open] = useState(''),
    [admin, role] = useState(false),
    [pending, fetching] = useState(true);
  const [filter, filterBy] = useState('all');
  const [searchOpen,toggleSearch]=useState(false);
  const [mentorView,setMentorView]=useState<'search'|'apply'>('search');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [compact,setCompact]=useState(()=>window.matchMedia('(max-width:1100px)').matches);
  useEffect(()=>{
    const viewport=window.matchMedia('(max-width:1100px)');
    function resize(){setCompact(viewport.matches);if(!viewport.matches)showInfo(false)}
    viewport.addEventListener('change',resize);
    return ()=>viewport.removeEventListener('change',resize);
  },[]);
  const [info, showInfo] = useState(false);
  const panel = useRef<HTMLDialogElement>(null);
  const selected = rooms.find((r) => r.id === params.get('room'));
  const currentRoom=useRef<string|null>(params.get('room'));
  currentRoom.current=params.get('room');
  const [confirmDirect,setConfirmDirect]=useState<string|null>(null);
  const [directError,setDirectError]=useState('');
  const [directBusy,setDirectBusy]=useState(false);
  const directLock=useRef(false);
  const roomFetchGeneration=useRef(0);
  const confirmHeading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{setConfirmDirect(null);setDirectError('')},[selected?.id]);
  useEffect(()=>{if(confirmDirect)confirmHeading.current?.focus({preventScroll:true})},[confirmDirect]);

  const listTitle = useRef<HTMLHeadingElement>(null);
  const conversation = useRef<HTMLElement>(null);
  const messenger = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const workspace=messenger.current;
    if (!workspace || inbox || mentor) return;
    const menu=workspace.parentElement?.querySelector('.edu-comms-nav');
    const mast=document.querySelector('.interior-mast-frame');
    const viewport=window.visualViewport;
    function fit() {
      if (!workspace) return;
      const fullHeight=viewport?.height ?? window.innerHeight;
      const chrome=workspace.getBoundingClientRect().top + window.scrollY;
      workspace.style.setProperty('--thread-height', `${Math.max(0,fullHeight-chrome)}px`);
    }
    const observer=new ResizeObserver(fit);
    if(menu) observer.observe(menu);
    if(mast) observer.observe(mast);
    viewport?.addEventListener('resize',fit);
    window.addEventListener('resize',fit);
    fit();
    return () => {
      observer.disconnect();
      viewport?.removeEventListener('resize',fit);
      window.removeEventListener('resize',fit);
    };
  },[inbox,mentor]);
  const nextFocus = useRef<'list'|'conversation'|null>(null);
  useEffect(() => {
    if (!nextFocus.current) return;
    const target = nextFocus.current;
    if (target === 'conversation' && !selected && !mode) return;
    const frame = requestAnimationFrame(() => {
      (target === 'list' ? listTitle.current : conversation.current)?.focus({preventScroll:true});
      nextFocus.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [selected, mode]);
  const focusRoom = () => { if (window.matchMedia('(max-width:740px)').matches) nextFocus.current = 'conversation'; };
  const closeMobile = () => { nextFocus.current = 'list'; open(''); route({}); };
  useEffect(() => {
    const el=panel.current;
    if(!el || !info) return;
    el.showModal();
    const previous=document.body.style.overflow;
    document.body.style.overflow='hidden';
    return ()=>{ el.close(); document.body.style.overflow=previous; };
  },[info]);
  useEffect(()=>{ showInfo(false); },[selected?.id, path, mode]);
  const update = useCallback(() => pulse((v) => v + 1), []);
  useEffect(() => {
    let live = true;
    myProjects(user).then(({ data, error }) => {
      if (live) {
        set(data ?? []);
        warn(error ? 'Не удалось загрузить проекты.' : '');
        fetching(false);
      }
    });
    if (!enabled)
      return () => {
        live = false;
      };
    supabase.rpc('is_admin').then(({ data }) => {
      if (live) role(data === true);
    });
    const channel = supabase
      .channel('inbox:' + user)
      .on(
        'postgres_changes',
        { schema: 'public', table: 'edu_updates', event: '*', filter: 'uid=eq.' + user },
        update,
      )
      .on('system', {}, ({ extension, status }) => {
        if (extension === 'postgres_changes' && status === 'ok' && live) update();
      })
      .subscribe();
    const timer = setInterval(() => {
      if (!document.hidden) update();
    }, 30000);
    return () => {
      live = false;
      clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [user, update]);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const generation=++roomFetchGeneration.current;
    Promise.all([call<Box>('inbox'), call<Room[]>('rooms')])
      .then(([data, r]) => {
        if (live && generation===roomFetchGeneration.current) {
          load(data);
          list(r);
        }
      })
      .catch((e) => {
        if (live && generation===roomFetchGeneration.current) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [rev, path]);
  async function act(op: string, args: Record<string, unknown>) {
    wait(true);
    fail('');
    try {
      const data = await call<string>(op, args);
      if (op === 'create') {
        open('');
        route({ room: data });
      }
      update();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function deleteDirect(room:Room,scope:'self'|'both') {
    if(!enabled||room.kind!=='direct'||room.id!==confirmDirect||directLock.current) return;
    directLock.current=true;setDirectBusy(true);setDirectError('');
    try {
      const ok=await call<boolean>('delete_direct',{scope:room.id,action:scope});
      if(ok!==true)throw Error('Удаление не подтверждено. Попробуйте снова.');
      ++roomFetchGeneration.current;
      list(current=>current.filter(item=>item.id!==room.id));
      setConfirmDirect(null);
      if(currentRoom.current===room.id){
        nextFocus.current='list';showInfo(false);open('');route({});
      }
      update();
    }catch(err){
      setDirectError(err instanceof Error ? err.message : 'Не удалось удалить диалог.');
    }finally{
      directLock.current=false;setDirectBusy(false);
    }
  }
  async function openAcceptedDirect(roomId:string) {
    if(directLock.current)return;
    if(rooms.some(room=>room.id===roomId)){
      navigate('/chats?room='+encodeURIComponent(roomId));return;
    }
    directLock.current=true;setDirectBusy(true);fail('');
    try{
      const ok=await call<boolean>('reopen_direct',{scope:roomId});
      if(ok!==true)throw Error('Не удалось открыть диалог.');
      ++roomFetchGeneration.current;
      update();
      navigate('/chats?room='+encodeURIComponent(roomId));
    }catch(err){
      fail(err instanceof Error ? err.message : 'Не удалось открыть диалог.');
    }finally{
      directLock.current=false;setDirectBusy(false);
    }
  }
  async function dismissNotification(id?: number) {
    if (busy) return;
    wait(true);
    fail('');
    try {
      const { error } = await supabase.rpc('edu_dismiss_notification', { note_id: id ?? null });
      if (error) throw Error('Не удалось убрать уведомление. Попробуйте ещё раз.');
      load((current) => ({ ...current, notes: current.notes.filter(note => id === undefined ? !note.seen : note.id !== id) }));
      update();
    } catch (err) {
      fail((err as Error).message);
    } finally {
      wait(false);
    }
  }
  const requestId = params.get('request');
  const revealedRequest = useRef('');
  useEffect(() => {
    const key = requestId && (inbox || mentor) ? location.key + ':' + requestId : '';
    if (!key) { revealedRequest.current = ''; return; }
    if (revealedRequest.current === key) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById('request-' + requestId);
      if (!target) return;
      revealedRequest.current = key;
      if (!document.querySelector('dialog[open]')) target.focus({preventScroll:true});
      target.scrollIntoView({block:'center',behavior:'instant'});
    });
    return () => cancelAnimationFrame(frame);
  },[requestId,box,inbox,mentor,location.key]);
  const requests = box.requests.filter((r) => !mentor || r.kind === 'mentor');
  const cards = requests.map((r) => (
    <div className={'line scroll-mt-24 comms-request'+(r.id===requestId?' comms-request--linked':'')} tabIndex={-1} aria-label={(r.outgoing?'Запрос для @':'Запрос от @')+r.handle+' · '+names[r.status]} data-status={r.status} id={"request-"+r.id} key={r.id}>
      <div>
        <b>
          {r.kind === 'direct' ? 'Запрос на переписку' : names[r.kind]} {r.title} {r.member_role === 'mentor' ? '· Наставник' : ''}
        </b>
        <p aria-live="polite">
          {r.outgoing ? 'Кому' : 'От'} @{r.handle} · {names[r.status]}
        </p>
        {r.kind === 'direct' && r.status === 'pending' && (
          <p className="note">{r.outgoing ? 'Чат откроется, когда получатель примет запрос.' : 'Если примете запрос, вы сможете написать друг другу.'}</p>
        )}
        {r.status === 'accepted' && r.room && (
          r.kind==='direct' ?
            <button type="button" className="comms-request__open" disabled={directBusy} onClick={()=>{if(r.room)void openAcceptedDirect(r.room)}}>
              <MessageCircle size={17} aria-hidden="true"/> Открыть чат
            </button> :
            <Link className="comms-request__open" to={'/chats?room=' + encodeURIComponent(r.room)}>
              <MessageCircle size={17} aria-hidden="true"/> Открыть чат
            </Link>
        )}
        {r.project && (
          <Link className="underline" to={'/projects/' + r.project + '?tab=discussion'}>
            Открыть чат проекта
          </Link>
        )}
      </div>
      {r.status === 'pending' && (
        <div className="actions">
          {(r.outgoing ? ['revoked'] : ['accepted', 'declined']).map((a) => (
            <button
              key={a}
              className={a === 'accepted' ? 'action' : 'subtle'}
              disabled={busy}
              onClick={() => act('answer', { id: r.id, action: a })}
            >
              {a === 'revoked' ? 'Отозвать' : a === 'accepted' ? 'Принять' : 'Отклонить'}
            </button>
          ))}
        </div>
      )}
    </div>
  ));
  const match = (s: string) => s?.toLowerCase().includes(query.toLowerCase());
  const other = rooms.filter((r) => (filter === 'all' || r.kind === filter || (filter === 'group' && r.kind === 'community')) && (!unreadOnly || r.unread>0) && match([r.title,r.handle && '@'+r.handle,r.preview].join(' ')));
  const own = projects.filter((p) => (filter==='all' || filter==='project') && !unreadOnly && match(p.title));
  const categories = [['all','Все чаты',MessagesSquare],['direct','Личные',UserRound],['group','Группы',Users],['project','Проекты',FolderKanban],['mentor','Наставники',GraduationCap],['study','Учебные группы',MessageCircle],['support','Администратор',Headset]] as const;
  const contextContent = <> <h2>{selected ? 'О диалоге' : 'Запросы'}</h2>
            {selected ? (
              <>
                {['group', 'study', 'community'].includes(selected.kind) && (
                  <Roster key={selected.id} room={selected} rev={rev} act={act} />
                )}
                <div className="dialog-identity"><Face name={selected.title} url={selected.avatar} privatePath={selected.avatar_path}/><strong>{selected.title}</strong><span>{names[selected.kind]}</span>
                  {selected.handle && <Link to={'/people/'+encodeURIComponent(selected.handle)}>Профиль собеседника<ChevronRight size={16}/></Link>}
                </div>
                <p>{selected.about}</p>
                <p>{selected.rules}</p>
                {['pin', 'mute'].map((op, i) => (
                  <button key={op} className="line room-setting" onClick={() => act(op, { scope: selected.id })}>
                    {i ? (selected.muted ? <Bell size={17}/> : <BellOff size={17}/>) : (selected.pinned ? <PinOff size={17}/> : <Pin size={17}/>)}
                    {i
                      ? selected.muted
                        ? 'Включить уведомления'
                        : 'Отключить уведомления'
                      : selected.pinned
                        ? 'Открепить'
                        : 'Закрепить'}
                  </button>
                ))}
                {selected.kind==='direct'&&enabled&&<div className="edu-chat-danger">
                  {confirmDirect!==selected.id?
                    <button type="button" className="edu-chat-danger__trigger" disabled={directBusy} onClick={()=>{setDirectError('');setConfirmDirect(selected.id)}}>
                      <Trash2 size={17} aria-hidden="true"/> Удалить диалог
                    </button>:
                    <section className="edu-chat-confirm" aria-label="Удаление личного диалога" aria-busy={directBusy}>
                      <h3 ref={confirmHeading} tabIndex={-1}>Удалить диалог?</h3>
                      <p>Выберите, у кого исчезнет переписка с {selected.title}.</p>
                      <div className="edu-chat-choices">
                        <button type="button" disabled={directBusy} onClick={()=>void deleteDirect(selected,'self')}>
                          <strong>Удалить у себя</strong><span>Чат и его история исчезнут только у вас. У собеседника переписка останется.</span>
                        </button>
                        <button type="button" className="edu-chat-danger__both" disabled={directBusy} onClick={()=>void deleteDirect(selected,'both')}>
                          <strong>Удалить у обоих</strong><span>Чат и история исчезнут у обоих участников. Это действие нельзя отменить.</span>
                        </button>
                      </div>
                      {directError&&<p role="alert" className="edu-chat-action-error">{directError}</p>}
                      {directBusy&&<p role="status">Удаляем диалог…</p>}
                      <button type="button" className="edu-chat-action-cancel" disabled={directBusy} onClick={()=>{setConfirmDirect(null);setDirectError('')}}>Отмена</button>
                    </section>}
                </div>}
                {selected.owner && ['group', 'study', 'community'].includes(selected.kind) && (
                  <People key={selected.id} kind="group" scope={selected.id} />
                )}
              </>
            ) : (
              <>
                <p className="note">
                  Приглашения и запросы на общение можно принять или отклонить в центре уведомлений.
                </p>
                <Link to="/notifications">Открыть уведомления →</Link>
              </>
            )}
          </>;
  return (
    <main className={inbox ? "connected edu-notice-history" : mentor ? "connected edu-mentorship" : "connected edu-chats-page"}>
      <CommunicationNav/>
      {error && (
        <p role="alert" className="p-4">
          {error}{' '}
          <button
            onClick={() => {
              fail('');
              update();
            }}
          >
            Повторить
          </button>
        </p>
      )}
      {inbox || mentor ? (
        <>
          <SectionIntro label={mentor?'Сопровождение проектов':'События и запросы'} title={mentor?'Наставничество':'Уведомления'}
            description={mentor?'Задайте вопрос по учёбе или проекту и обсудите его с наставником.':'Сообщения, приглашения и обновления по проектам.'} photo={mentor?'/images/rig-1751.webp':undefined}>

          </SectionIntro>
          <div className={mentor?'wrap edu-mentor-workspace':'wrap edu-notifications-workspace'}>
            {mentor&&<div className="edu-mentor-switch" role="group" aria-label="Режим наставничества"><button type="button" aria-pressed={mentorView==='search'} onClick={()=>setMentorView('search')}>Найти наставника</button><button type="button" aria-pressed={mentorView==='apply'} onClick={()=>setMentorView('apply')}>Заявка на наставничество</button></div>}
            {(!mentor||mentorView==='search')&&<div className="spread comms-inbox-grid">
              <section className="sheet">
                <h2>{mentor ? 'Мои консультации' : 'Лента событий'}</h2>
                {!enabled ? (
                  <p>
                    {mentor ? 'После принятия запроса здесь откроется переписка с наставником.' : unavailable}
                  </p>
                ) : mentor ? (
                  !rooms.some(r=>r.kind==='mentor') ? <p className="mentor-help">Консультаций пока нет. Отправьте первый запрос ниже.</p> : rooms
                    .filter((r) => r.kind === 'mentor')
                    .map((r) => (
                      <Link key={r.id} className="line mentor-thread-link" to={'/chats?room=' + r.id}>
                        <GraduationCap size={18} aria-hidden="true"/><strong>{r.title}</strong><ChevronRight size={17} aria-hidden="true"/>
                      </Link>
                    ))
                ) : (
                  <>
                    <div className="edu-notification-summary"><Bell size={18} aria-hidden="true"/><b>{box.unread??box.notes.filter(n=>!n.seen).length}</b><span>Непрочитанные</span></div>
                    {(!!box.unread || box.notes.some(n => n.seen)) && <div className="comms-notice-actions">
                      {!!box.unread && <button type="button" className="subtle" disabled={busy} onClick={() => act('seen', { id: 'all' })}>Прочитать всё</button>}
                      {box.notes.some(n => n.seen) && <button type="button" className="subtle" disabled={busy} onClick={() => void dismissNotification()}>Очистить прочитанные</button>}
                    </div>}
                    {box.notes.map((n) => (
                      <div className={'comms-notice-row'+(n.seen?'':' fresh')} key={n.id}>
                        <Link className={'line notice'+(n.seen?'':' fresh')} to={/^\/(?![/\\])/.test(n.link)?n.link:'/notifications'}
                          onClick={() => { if (!n.seen) void act('seen', { id: n.id }); }}>
                          <span className="notice-kind">{n.link.startsWith('/chats') ? <MessageCircle size={19}/> : n.link.startsWith('/projects') ? <FolderKanban size={19}/> : n.link.startsWith('/cabinet?course=') ? <GraduationCap size={19}/> : n.link.startsWith('/profile?tab=achievements') ? <Heart size={19}/> : <Bell size={19}/>}</span>
                          <span><strong>{n.title}</strong><small>{n.seen ? 'Прочитано' : 'Новое'}{n.created ? ' · ' + new Date(n.created).toLocaleDateString('ru-RU') : ''}</small></span>
                          <ChevronRight size={17} aria-hidden="true"/>
                        </Link>
                        <button type="button" className="comms-notice-dismiss" disabled={busy} aria-label="Убрать уведомление" title="Убрать уведомление" onClick={() => void dismissNotification(n.id)}><X size={17}/></button>
                      </div>
                    ))}
                    {!box.notes.length && !error && <p>Новых событий пока нет.</p>}
                  </>
                )}
                {mentor && (
                  <>
                    <h2 className="mt-6" id="mentor-search">Поиск наставника</h2>
                    <p className="mentor-help">Найдите наставника по нику и отправьте запрос. Когда наставник примет его, откроется чат, где можно задать вопрос.</p>
                    <People kind="mentor" />
                  </>
                )}
              </section>
              <section className="sheet">
                <h2>Запросы и приглашения</h2>
                {cards}
                {!cards.length && (
                  <p>
                    {enabled
                      ? 'Запросов пока нет.'
                      : 'Полученные приглашения можно будет принять или отклонить здесь.'}
                  </p>
                )}
              </section>
            </div>}
            {mentor&&mentorView==='apply'&&<MentorApplication key={user} admin={admin}/>}
          </div>
        </>
      ) : (
        <div ref={messenger} className={selected || mode ? 'messenger opened' : 'messenger'}>
          <aside>
            <section className="room-categories" aria-label="Тип диалога">
                <span className="rooms-kicker" aria-hidden="true">Общение</span>
              {categories.map(([key,label,Icon])=><button key={key} type="button" aria-pressed={filter===key} onClick={()=>{if(key==='support'||filter==='support'){open('');route({});}filterBy(key);setUnreadOnly(false);}}><Icon size={18} aria-hidden="true"/><span>{label}</span></button>)}
            </section>
            {filter==='support'?<div className="edu-support-category-panel"><div className="rooms-heading"><h2 ref={listTitle} tabIndex={-1}>Администратор</h2></div><button className="room project-room edu-support-link" type="button" aria-current={mode==='support'||undefined} onClick={()=>{focusRoom();open('support');route({});}}><span className="project-room-mark"><Headset size={20} aria-hidden="true"/></span><span className="room-copy"><strong>Администратор</strong><span>Чат поддержки</span></span><ChevronRight size={17} aria-hidden="true"/></button></div>:<><div className="rooms-heading"><h2 ref={listTitle} tabIndex={-1}>Чаты</h2><button type="button" className="edu-chat-search-toggle" aria-label={searchOpen?'Закрыть поиск диалогов':'Поиск диалогов'} aria-expanded={searchOpen} onClick={()=>{if(searchOpen)type('');toggleSearch(value=>!value)}}><Search size={19} aria-hidden="true"/></button></div>
            {searchOpen&&<input autoFocus
              className="search"
              type="search"
              aria-label="Поиск диалогов"
              placeholder="Поиск диалогов"
              value={query}
              onChange={(e) => type(e.target.value)}
              onKeyDown={e=>{if(e.key==='Escape'){toggleSearch(false);type('');listTitle.current?.focus()}}}
            />}
            <div className="actions my-4">
              <button className="action" onClick={() => {focusRoom();open('direct')}}>
                <MessageSquarePlus size={16} />
                Найти участника
              </button>
              <button className="subtle" onClick={() => {focusRoom();open('group')}}>
                <Users size={16} />
                Группа
              </button>
            </div>
            <div className="room-results-heading"><small>{filter==='project'?'Пространства проектов':'Диалоги'}</small>{filter!=='project' && <button type="button" aria-pressed={unreadOnly} onClick={()=>setUnreadOnly(!unreadOnly)}><span aria-hidden="true"/>Непрочитанные</button>}</div>
            {other.map((r) => (
              <button
                className="room"
                key={r.id}
                aria-current={selected === r || undefined}
                onClick={() => {
                  focusRoom();
                  open('');
                  route({ room: r.id });
                }}
              >
                <Face name={r.title} url={r.avatar} privatePath={r.avatar_path}/>
                <span className="room-copy">
                  <strong>{r.pinned ? '★ ' : ''}{r.title}</strong>
                  <span>{r.preview || names[r.kind]}</span>
                </span>
                <span className="room-meta">
                  {r.sent && <time>{new Date(r.sent).toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'})}</time>}
                  {r.unread>0 && <b>{r.unread}</b>}
                </span>
              </button>
            ))}
            {!!own.length && filter!=='project' && <small>Проекты</small>}
            {own.map((p) => (
              <Link className="room project-room" key={p.id} to={'/projects/' + p.id + '?tab=discussion'}>
                <span className="project-room-mark"><FolderKanban size={20} aria-hidden="true"/></span><span className="room-copy"><strong>{p.title}</strong><span>Обсуждение проекта</span></span><ChevronRight size={17} aria-hidden="true"/>
              </Link>
            ))}
            {pending ? <p className="rooms-empty" role="status">Загружаем диалоги…</p> : projectError ? <p className="rooms-empty" role="alert">{projectError}</p> : !own.length && !other.length && <p className="rooms-empty">{query.trim()?'Ничего не найдено. Попробуйте другое имя или название.':unreadOnly?'Непрочитанных сообщений нет.':filter==='project'?'Обсуждений проектов пока нет.':'Диалогов пока нет.'}</p>}
            </>}
          </aside>
          <section className="conversation" ref={conversation} tabIndex={-1} aria-label={selected && !mode ? "Переписка: "+selected.title : mode==='support'?'Переписка с администратором':"Общение"}>
            {selected && !mode && <button className="thread-info" aria-haspopup="dialog" aria-label="О диалоге" onClick={()=>showInfo(true)}><PanelRight size={21}/></button>}
            {selected && !mode && (
              <button className="back-list" onClick={closeMobile}>
                <ArrowLeft size={16} aria-hidden="true"/> Все чаты
              </button>
            )}
            {mode === 'support' ? <SupportChat key={user} userId={user} onBack={()=>{if(window.matchMedia('(max-width:740px)').matches)closeMobile();else open('');}}/> : mode ? (
              <>
                <button className="subtle mb-4" onClick={()=>{if(window.matchMedia('(max-width:740px)').matches)closeMobile();else open('')}}>
                  <ArrowLeft size={16} />
                  Назад
                </button>
                {mode === 'direct' ? (
                  <>
                    <h2>Найти участника</h2>
                    <People kind="direct" />
                  </>
                ) : (
                  <>
                    <h2>Создать группу</h2>
                    {!enabled ? (
                      <p>{unavailable}</p>
                    ) : (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void act('create', Object.fromEntries(new FormData(e.currentTarget)));
                        }}
                      >
                        <label className="edu-field">
                          Формат
                          <select name="kind">
                            <option value="group">Закрытая группа</option>
                            <option value="study">Учебная группа</option>
                            {admin && <option value="community">Модерируемое сообщество</option>}
                          </select>
                        </label>
                        {['title', 'about', 'rules'].map((k, i) => (
                          <label key={k} className="edu-field">
                            {['Название', 'Описание', 'Правила'][i]}
                            <textarea name={k} maxLength={[100, 500, 1000][i]} required={!i} />
                          </label>
                        ))}
                        <button disabled={busy} className="action">
                          Создать
                        </button>
                      </form>
                    )}
                  </>
                )}
              </>
            ) : selected ? (
              <Thread key={selected.id} room={selected} rev={rev} update={update} />
            ) : (
              <div className="conversation-start"><MessagesSquare size={27} aria-hidden="true"/>
                <h1>{filter==='support'?'Чат с администратором':enabled ? 'Чаты и обсуждения' : 'Обсуждения проектов'}</h1>
                <p>{filter==='support'?'Откройте «Администратор» слева, чтобы написать команде платформы.':enabled ? 'Откройте диалог в списке или нажмите «Найти участника», чтобы написать участнику.' : 'Выберите проект в списке. Личные сообщения и группы пока недоступны.'}</p>
              </div>
            )}
          </section>
          {((selected&&!mode&&!compact)||(!selected&&!mode&&box.requests.some(r=>!r.outgoing&&r.status==='pending')))&&<aside className="context">
            {contextContent}</aside>}
          <dialog className="thread-sheet" ref={panel} onClose={()=>showInfo(false)} aria-label="О диалоге">
            <button className="sheet-close" aria-label="Закрыть сведения" onClick={()=>showInfo(false)}><X/></button>
            {info && contextContent}
          </dialog>
        </div>
      )}
    </main>
  );
}
function Attachment({ path }: { path: string }) {
  const [url, set] = useState(''),
    [failed, fail] = useState(false);
  useEffect(() => {
    let live = true,
      src = '';
    fetchMedia(path)
      .then((u) => {
        src = u;
        if (live) set(u);
        else URL.revokeObjectURL(u);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
      if (src) URL.revokeObjectURL(src);
    };
  }, [path]);
  return url ? (
    <a href={url} download={path.endsWith('pdf') ? 'Материал.pdf' : 'Изображение.webp'}>
      {path.endsWith('pdf') ? (
        'Скачать PDF'
      ) : (
        <img className="max-h-60 rounded-lg" src={url} alt="Вложение" />
      )}
    </a>
  ) : (
    <span>{failed ? 'Вложение недоступно' : 'Загрузка…'}</span>
  );
}
function Roster({
  room,
  rev,
  act,
}: {
  room: Room;
  rev: number;
  act: (op: string, args: Record<string, unknown>) => void;
}) {
  const [members, list] = useState<{ handle: string; moderator: boolean; owner: boolean; self: boolean }[]>(
    [],
  );
  const [failed, fail] = useState(false);
  useEffect(() => {
    let live = true;
    call<typeof members>('members', { scope: room.id })
      .then((m) => {
        if (live) {
          list(m);
          fail(false);
        }
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [room.id, rev]);
  return (
    <details>
      <summary>Участники · {members.length}</summary>
      {failed && <p>Не удалось загрузить участников.</p>}
      {members.map((m) => (
        <div className="py-3 border-b" key={m.handle}>
          @{m.handle} · {m.owner ? 'Владелец' : m.moderator ? 'Модератор' : 'Участник'}
          {room.owner && !m.self && (
            <div className="actions text-sm">
              <button onClick={() => act('promote', { scope: room.id, name: m.handle })}>
                {m.moderator ? 'Снять права' : 'Сделать модератором'}
              </button>
              <button
                onClick={() => {
                  if (confirm('Исключить @' + m.handle + ' из группы?'))
                    act('exclude', { scope: room.id, name: m.handle });
                }}
              >
                Исключить
              </button>
            </div>
          )}
        </div>
      ))}
    </details>
  );
}
type Post = {
  review?: string;
  attachment?: string;
  id: number;
  body: string;
  mine: boolean;
  handle: string;
  removed: boolean;
  reply: number;
  created: string;
  display?: string;
  avatar?: string;
  avatar_path?: string;
  edited: boolean;
  likes: number;
  liked?: boolean;
};
function Thread({ room, rev, update }: { room: Room; rev: number; update: () => void }) {
  const scope = room.id;
  const [threadParams] = useSearchParams();
  const focusedMessage = threadParams.get('message');
  const lastFocused = useRef<string | null>(null);
  const [searching, reveal]=useState(false);
  const [needle, queryText]=useState('');
  const [files, showFiles]=useState(false);
  const composer=useRef<HTMLTextAreaElement>(null);
  const uid = useOutletContext<string>();
  const [file, choose] = useState<File>();
  const uploaded = useRef<string>();
  const picker = useRef<HTMLInputElement>(null);
  const [items, set] = useState<Post[]>([]),
    [more, next] = useState(false),
    [busy, wait] = useState(false);
  const [body, type] = useState(''),
    [error, fail] = useState(''),
    [reply, quote] = useState<Post>(),
    [editing, edit] = useState<Post>();
  const nonce = useRef(crypto.randomUUID()),
    feed = useRef<HTMLDivElement>(null),
    last = useRef(0);
  const [pages, count] = useState(1);
  const filtered = useRef(false);
  filtered.current=!!needle.trim() || files;
  useEffect(() => {
    let live = true;
    async function load() {
      let rows: Post[] = [];
      for (let i = 0; i < pages; i++) {
        const batch = await call<Post[]>('history', { scope, before: rows[0]?.id });
        if (!live) return;
        rows = [...batch, ...rows];
        next(batch.length === 40);
        if (batch.length < 40) break;
      }
      const end = rows[rows.length - 1]?.id || 0;
      const el = feed.current;
      const bottom = el && el.scrollHeight - el.scrollTop - el.clientHeight < 90;
      const top = el?.scrollHeight || 0;
      set(rows);
      requestAnimationFrame(() => {
        if (!live || !el || filtered.current) return;
        if (!last.current || (bottom && end > last.current)) el.scrollTop = el.scrollHeight;
        else if (el.scrollHeight > top && end === last.current) el.scrollTop += el.scrollHeight - top;
        if (!document.hidden && end > last.current && el.scrollHeight - el.scrollTop - el.clientHeight < 90) {
          last.current = end;
          void call('read', { scope, post: end })
            .then(update)
            .catch(() => {
              last.current = 0;
            });
        }
      });
    }
    load().catch((e) => {
      if (live) fail(e.message);
    });
    return () => {
      live = false;
    };
  }, [scope, rev, pages, update]);
  useEffect(() => {
    if (!focusedMessage || focusedMessage === lastFocused.current || !items.some(m => String(m.id) === focusedMessage)) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById('chat-post-' + focusedMessage);
      if (target) {
        target.scrollIntoView({ block: 'center' });
        target.focus({ preventScroll: true });
        lastFocused.current = focusedMessage;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [focusedMessage, items]);
  function clear() {
    choose(undefined);
    uploaded.current = undefined;
    if (picker.current) picker.current.value = '';
    type('');
    quote(undefined);
    edit(undefined);
    nonce.current = crypto.randomUUID();
  }
  async function action(op: string, post?: number, decision?: string) {
    if (busy) return;
    wait(true);
    fail('');
    try {
      if (file && op === 'send' && !uploaded.current)
        uploaded.current = await upload(file, uid, 'room', scope);
      await call(op, {
        scope,
        post,
        body: body.trim() || file?.name,
        nonce: nonce.current,
        attachment: uploaded.current,
        action: decision,
      });
      if (op === 'edit' || op === 'send') {clear(); showFiles(false); queryText(''); reveal(false);}
      if (op === 'flag') fail('Жалоба передана на рассмотрение.');
      update();
    } catch (err) {
      fail((err as Error).message);
    } finally {
      wait(false);
    }
  }
  const visible = items.filter(m=>(!files || (!m.removed && m.attachment)) && (!needle.trim() || (!m.removed && [m.body,m.display,m.handle].join(' ').toLocaleLowerCase().includes(needle.trim().toLocaleLowerCase()))));
  return (
    <>
      <h2><Face name={room.title} url={room.avatar} privatePath={room.avatar_path}/> {room.handle ? <Link to={'/people/'+encodeURIComponent(room.handle)}>{room.title}</Link> : room.title}</h2>
      <div className="thread-tabs">
        <button type="button" aria-pressed={!files} onClick={()=>showFiles(false)}>Сообщения</button>
        {media && <button type="button" aria-pressed={files} onClick={()=>showFiles(true)}>Файлы</button>}
        <button type="button" aria-label="Поиск в переписке" aria-expanded={searching} onClick={()=>{reveal(!searching);queryText('')}}><Search size={18}/>Поиск</button>
      </div>
      {searching && <input className="thread-search" type="search" autoFocus aria-label="Поиск по загруженным сообщениям" placeholder="Поиск по загруженным сообщениям" value={needle} onChange={e=>queryText(e.target.value)}/>}
      {room.pinned_text && (
        <p className="p-3 mb-2 border-l-4 border-amber-500 truncate">Закреплено · {room.pinned_text}</p>
      )}
      <div
        className="posts"
        ref={feed}
        onScroll={(e) => {
          const el = e.currentTarget,
            end = items[items.length - 1]?.id;
          if (
            files || needle || !end ||
            end <= last.current ||
            document.hidden ||
            el.scrollHeight - el.scrollTop - el.clientHeight >= 90
          )
            return;
          last.current = end;
          void call('read', { scope, post: end })
            .then(update)
            .catch(() => {
              last.current = 0;
            });
        }}
      >
        {more && (
          <button className="subtle" onClick={() => count((p) => p + 1)}>
            Ранее
          </button>
        )}
        {!visible.length && (files || needle) && <p className="note">В загруженной переписке ничего не найдено.{more && ' Загрузите более ранние сообщения.'}</p>}
        {visible.map((m) => (
          <article key={m.id} id={'chat-post-' + m.id} tabIndex={-1} className={(m.mine ? 'mine ' : '') + (String(m.id) === focusedMessage ? 'comms-target-message' : '')}>
            <Face name={m.display || m.handle || 'Участник'} url={m.avatar} privatePath={m.avatar_path}/> <b>{m.mine ? 'Вы' : m.handle ? <Link to={'/people/'+encodeURIComponent(m.handle)}>{m.display || '@'+m.handle}</Link> : m.display || 'Участник'}</b>{' '}
            <time>{new Date(m.created).toLocaleString('ru')}</time>
            {m.reply && (
              <blockquote>
                {items.find((x) => x.id === m.reply)?.body || 'Ответ на более раннее сообщение'}
              </blockquote>
            )}
            {media && !m.removed && m.attachment && <Attachment path={m.attachment} />}
            <p className="whitespace-pre-wrap">{m.body}</p>
            {!m.removed && m.edited && 'Изменено'}
            {m.review && !m.removed && (
              <b>{m.review === 'approved' ? 'Работа одобрена' : 'Нужна доработка'}</b>
            )}
            {!m.removed && (
              <div className="actions">
                {room.moderator && (
                  <button onClick={() => action('pin_post', m.id)}>Закрепить / открепить</button>
                )}
                {room.moderator && !m.mine && (
                  <button className="message-tool" title="Удалить" aria-label="Удалить"
                    onClick={() => {
                      if (confirm('Удалить сообщение?')) void action('remove', m.id);
                    }}
                  ><Trash2 size={16}/></button>
                )}
                {room.kind === 'mentor' && !room.owner && !m.mine && (
                  <>
                    <button onClick={() => action('review', m.id, 'approved')}>Одобрить</button>
                    <button onClick={() => action('review', m.id, 'revision')}>Запросить доработку</button>
                  </>
                )}
                <button type="button" className="comms-like" aria-pressed={!!m.liked} aria-label={"Нравится: "+m.likes}
                  onClick={() => action('like', m.id)}><Heart size={15} fill={m.liked ? 'currentColor' : 'none'} aria-hidden="true"/> {m.likes}</button>
                <button
                  onClick={() => {
                    composer.current?.focus(); quote(m);
                    edit(undefined);
                  }}
                >
                  <Reply size={15}/>Ответить
                </button>
                {m.mine ? (
                  <>
                    <button className="message-tool" title="Изменить" aria-label="Изменить"
                      onClick={() => {
                        clear();
                        composer.current?.focus(); edit(m);
                        quote(undefined);
                        type(m.body);
                      }}
                    ><Pencil size={16}/></button>
                    <button className="message-tool" title="Удалить" aria-label="Удалить"
                      onClick={() => {
                        if (confirm('Удалить сообщение?')) void action('remove', m.id);
                      }}
                    ><Trash2 size={16}/></button>
                  </>
                ) : (
                  <>
                    <button className="message-tool" title="Пожаловаться" aria-label="Пожаловаться" onClick={() => action('flag', m.id)}><Flag size={16}/></button>
                    <button className="message-tool" title="Блокировать" aria-label="Блокировать"
                      onClick={() => {
                        if (confirm('Заблокировать отправителя?')) void action('block', m.id);
                      }}
                    ><Ban size={16}/></button>
                  </>
                )}
              </div>
            )}
          </article>
        ))}
      </div>
      <p role="status">{error}</p>
      {(editing || reply) && (
        <button className="note" onClick={clear}>
          {editing ? 'Редактирование' : 'Ответ'} · {(editing || reply)?.body.slice(0, 60)} ×
        </button>
      )}
      {file && <div className="attached-preview"><span>{file.name}</span><button type="button" aria-label="Убрать файл" onClick={()=>{choose(undefined);uploaded.current=undefined;if(picker.current)picker.current.value='';nonce.current=crypto.randomUUID()}}><X size={18}/></button></div>}
      <form
        className="band"
        onSubmit={(e) => {
          e.preventDefault();
          void action(editing ? 'edit' : 'send', editing?.id || reply?.id);
        }}
      >
        {media && !editing && (
          <label className="subtle attach-file" title="PDF, JPEG, PNG или WebP до 8 МБ">
            <Paperclip size={18}/>
            {file?.name || 'Файл'}
            <input
              disabled={busy}
              className="sr-only"
              aria-label="Прикрепить файл до 8 МБ" type="file"
              ref={picker}
              accept="image/png,image/jpeg,image/webp,application/pdf"
              onChange={(e) => {
                choose(e.target.files?.[0]);
                uploaded.current = undefined;
                nonce.current = crypto.randomUUID();
              }}
            />
          </label>
        )}
        <textarea
          className="flex-1 min-w-0 border rounded-xl p-3"
          disabled={busy}
          maxLength={4000}
          ref={composer}
          aria-label="Текст сообщения"
          placeholder="Напишите сообщение…"
          value={body}
          onChange={(e) => {
            type(e.target.value);
            nonce.current = crypto.randomUUID();
          }}
        />
        <button className="action" disabled={busy || (!body.trim() && !file)} aria-label="Отправить">
          <Send size={18} />
        </button>
      </form>
    </>
  );
}



function Face({name,url,privatePath}:{name:string;url?:string;privatePath?:string}) {
  const [failed,setFailed]=useState('');
  const [photo,setPhoto]=useState<{path:string;url:string}>();
  useEffect(()=>{
    if (!media || !privatePath) return;
    let live=true;
    let local='';
    void fetchMedia(privatePath).then(src=>{
      if(!live) { URL.revokeObjectURL(src); return; }
      local=src;
      setPhoto({path:privatePath,url:src});
    }).catch(()=>{});
    return ()=>{live=false; if(local) URL.revokeObjectURL(local);};
  },[privatePath]);
  const src=privatePath && photo?.path===privatePath ? photo.url : url?.startsWith('https://') ? url : '';
  const initials=name.replace(/^@/,'').trim().split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase()
  return <span aria-hidden className="chat-face inline-grid place-items-center align-middle rounded-full w-8 h-8 bg-amber-100 text-gray-900 text-xs font-bold overflow-hidden">
    {src && src!==failed ? <img alt="" referrerPolicy="no-referrer" className="object-cover w-full h-full" src={src} onError={()=>setFailed(src)}/> : initials}
  </span>
}
