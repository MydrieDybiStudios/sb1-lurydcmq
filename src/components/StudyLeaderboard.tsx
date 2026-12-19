import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trophy, Medal, Crown, Sparkles, LockKeyhole } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { enabled } from '../lib/connected';
import './study-leaderboard.css';

type Board = {
  joined: boolean;
  can_opt_in: boolean;
  personal_points?:number;
  personal_place?:number|null;
  rows: {place:number;handle:string;points:number;is_me:boolean}[];
};

export default function StudyLeaderboard() {
  const [board,setBoard] = useState<Board>();
  const [state,setState] = useState<'loading'|'error'|'offline'|'ready'>('loading');
  const [change,setChange] = useState(false);
  const [message,setMessage] = useState('');
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    if(!enabled) return;
    const abort = new AbortController();
    supabase.rpc('edu_xp_leaderboard').abortSignal(abort.signal).then(({data,error})=>{
      if(abort.signal.aborted)return;
      if(error?.code==='PGRST202') setState('offline');
      else if(error || !data || !Array.isArray(data.rows)) setState('error');
      else {setBoard(data as Board);setState('ready');}
    },()=>{if(!abort.signal.aborted)setState('error');});
    return ()=>abort.abort();
  },[retry]);
  const toggle = async () => {
    if(!board || change)return;
    const desired = !board.joined;
    setChange(true);setMessage('');
    try {
      const {data,error} = await supabase.rpc('edu_set_xp_leaderboard',{p_visible:desired});
      if(error || !data || !Array.isArray(data.rows)) throw Error('Unavailable');
      setBoard(data as Board);
      setMessage(desired?(data.personal_points>0?'Участие включено.':'Участие включено. Строка появится после первых учебных XP.'):'Ваш @юзернейм скрыт из рейтинга.');
    } catch {
      setMessage('Не удалось сохранить настройку. Попробуйте обновить рейтинг.');
    } finally { setChange(false); }
  };
  return <section className="edu-study-board" id="leaderboard" aria-labelledby="study-board-title">
    <header className="edu-study-board__hero">
      <img src="/images/simulators/hydrodynamic.webp" alt="" width="619" height="410" decoding="async"/>
      <div className="edu-study-board__hero-content">
        <p className="edu-study-board__caption"><Trophy size={16} aria-hidden="true"/> Личный кабинет · Обучение</p>
        <h1 id="study-board-title">Учебный рейтинг</h1>
        <p className="edu-study-board__summary">В зачёте только XP за курсы и учебные достижения. Защиты и конкурсные призы не влияют на места.</p>
      </div>
    </header>
    <div className="edu-study-board__content">
    {!enabled || state==='offline' ? <p className="edu-study-board__state" role="status">Рейтинг пока недоступен.</p> : state==='loading' ? <p className="edu-study-board__state" role="status">Загружаем рейтинг…</p> : state==='error' ? <p className="edu-study-board__state" role="status">Не удалось загрузить рейтинг. <button onClick={()=>{setState('loading');setRetry(n=>n+1)}}>Повторить</button></p> : board && <>
      <div className="edu-study-board__summary-grid"><div><Sparkles size={20} aria-hidden="true"/><small>Ваши учебные XP</small><strong>{board.personal_points??board.rows.find(r=>r.is_me)?.points??'—'}</strong></div><div><Trophy size={20} aria-hidden="true"/><small>Ваше место</small><strong>{board.personal_place??board.rows.find(r=>r.is_me)?.place??'—'}</strong></div></div>
      <div className="edu-study-board__choice">
        <div><strong>{board.joined?'Вы участвуете':'Вы не участвуете'}</strong>
        <p>{board.joined ? 'Другие участники видят только ваш @юзернейм и учебные XP.' : 'Участие добровольное. В таблице видно только юзернейм и учебные XP.'}</p></div>
        {board.can_opt_in || board.joined ? <button className={!board.joined ? 'edu-study-board__join' : undefined} disabled={change} type="button" onClick={()=>void toggle()}>{change?'Сохраняем…':board.joined?'Скрыть себя':'Участвовать'}</button> : <Link to="/profile?settings=directory" state={{headerOrigin:'cabinet'}}>Разрешить поиск по юзернейму</Link>}
      </div>
      {message && <p className="edu-study-board__state" role="status">{message}</p>}
      {board.rows.length ? <table>
        <caption>Первые {board.rows.length} участников</caption>
        <thead><tr><th scope="col">Место</th><th scope="col">Участник</th><th scope="col">Учебные XP</th></tr></thead>
        <tbody>{board.rows.map(row=><tr key={row.handle} className={row.is_me?'edu-study-board__me':undefined}>
          <td><span className="edu-rank-place" data-place={row.place}>{row.place===1?<Crown size={16} aria-hidden="true"/>:row.place<=3?<Medal size={16} aria-hidden="true"/>:null}{row.place}</span></td><th scope="row">@{row.handle}{row.is_me && <small> · вы</small>}</th><td>{row.points} XP</td>
        </tr>)}</tbody>
      </table> : <div className="edu-study-board__empty"><LockKeyhole size={23} aria-hidden="true"/><div><h2>Первое место ещё свободно</h2><p>В таблицу попадают подтверждённые XP за итоговые тесты и учебные достижения. Старые результаты без подтверждения не учитываются.</p><Link to="/cabinet#courses">Перейти к курсам</Link></div></div>}
    </>}
    </div>
  </section>;
}

