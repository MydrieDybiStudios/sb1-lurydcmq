import {enabled,call} from '../lib/connected';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, ArrowLeft, MessageSquare, Users, Files, Crown, LogOut } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import TaskList from '../components/TaskList';
import FileList from '../components/FileList';
import Discussion from '../components/Discussion';
import InviteMember from '../components/InviteMember';
import {ProjectMentorQueue} from '../components/ProjectMentorRequests';
import ProjectJournal from '../components/ProjectJournal';
import {ProjectCoverEditor, ProjectCoverImage} from '../components/ProjectCoverMedia';

import { TeamContributionBadge, TeamContributionEditor } from '../components/ProjectContributions';

import { useTeamContributions } from '../lib/projectContributions';
import './workspace.css';
import './project-detail.css';
import './chat-actions.css';

type Details = {id:string;title:string;description:string;owner_id:string;created_at:string};
type Member = {user_id:string;role:string;name:string};
const tabs = [['overview','Обзор'],['members','Команда'],['tasks','Задачи'],['files','Материалы']] as const;

export default function ProjectDetail(){
  const {id} = useParams();
  const userId = useOutletContext<string>();
  return id ? <Workspace key={id} id={id} userId={userId}/> : null;
}

function Workspace({id,userId}:{id:string;userId:string}) {
  const navigate = useNavigate();
  const contributions = useTeamContributions(id);
  const [coverRevision,setCoverRevision]=useState(0);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState('');
  const [leaveOpen,setLeaveOpen]=useState(false);
  const leaveRef=useRef<HTMLDialogElement>(null);
  const leavingLock=useRef(false);
  useEffect(()=>{
    const dialog=leaveRef.current;
    if(leaveOpen&&dialog&&!dialog.open){dialog.showModal();dialog.querySelector<HTMLButtonElement>('.edu-chat-action-cancel')?.focus()}
    else if(!leaveOpen&&dialog?.open)dialog.close();
  },[leaveOpen]);
  const [visitedChat,setVisitedChat] = useState(false);
  const [params,setParams] = useSearchParams();
  const tab = params.get('tab') || 'overview';
  useEffect(()=>{if(tab==='discussion') setVisitedChat(true)},[tab]);
  const select = (name:string)=>setParams(name==='overview'?{}:{tab:name});
  const [project,setProject] = useState<Details|null>(null);
  const [failed,setFailed] = useState(false);
  const [members,setMembers] = useState<Member[]>([]);
  const [teamRevision,refreshTeam]=useState(0);
  useEffect(()=>{
    const refresh=()=>{if(document.visibilityState==='visible')refreshTeam(value=>value+1);};
    window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',refresh);
    return()=>{window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
  },[id,userId]);
  const [chatTeachers,setChatTeachers]=useState<Record<string,string>>({});
  useEffect(()=>{
    if(!enabled||tab!=='discussion')return;
    const ctl=new AbortController();
    supabase.rpc('edu_project_chat_teachers',{pid:id}).abortSignal(AbortSignal.any([ctl.signal,AbortSignal.timeout(8000)])).then(({data,error})=>{
      if(!ctl.signal.aborted)setChatTeachers(!error&&Array.isArray(data)?Object.fromEntries(data.map(row=>[row.user_id,row.display_name])):{});
    },()=>{if(!ctl.signal.aborted)setChatTeachers({});});
    return()=>ctl.abort();
  },[id,tab,userId]);
  const [changing,change] = useState(false);
  const [roleError,showRoleError] = useState(false);
  async function assign(member:Member){
    change(true);
    showRoleError(false);
    const desired=member.role==='member'?'moderator':'member';
    try {
      const {data,error}=await supabase.rpc('edu_team_role',{pid:id,participant:member.user_id,desired});
      if(error||!data) throw new Error();
      setMembers(list=>list.map(m=>m.user_id===member.user_id?{...m,role:desired}:m));
    } catch { showRoleError(true); } finally {change(false)}
  }
  const [memberError,setMemberError] = useState(false);
  const [counts,setCounts] = useState<{total:number;done:number}|null>(null);

  useEffect(()=>{
    const controller = new AbortController();
    const {signal} = controller;
    async function load(){
      const {data,error} = await supabase.from('projects')
        .select('id,title,description,owner_id,created_at').eq('id',id).abortSignal(signal).maybeSingle();
      if(signal.aborted) return;
      if(error || !data){setFailed(true);return;}
      setFailed(false);
      if(enabled){
        const team = await supabase.rpc('edu_team_directory',{pid:id}).abortSignal(signal);
        if(signal.aborted) return;
        setProject(data);
        setMemberError(!!team.error || !team.data?.some((m:Member)=>m.user_id===userId));
        setMembers((team.data ?? []).map((m:Member & {first_name:string|null;last_name:string|null})=>({
          user_id:m.user_id,role:m.role,
          name:m.user_id===userId?'Вы':[m.first_name,m.last_name].filter(Boolean).join(' ') || 'Участник'
        })));
        return;
      }
      const roster = await supabase.from('project_members').select('user_id,role').eq('project_id',id).abortSignal(signal);
      if(signal.aborted) return;
      const roles = new Map<string,string>((roster.data ?? []).map(m=>[m.user_id,m.role]));
      roles.set(data.owner_id,'owner');
      if(!roles.has(userId)){setFailed(true);return;}
      setProject(data);
      setMemberError(!!roster.error);
      const people = await supabase.from('profiles').select('id,first_name,last_name')
        .in('id',[...roles.keys()]).abortSignal(signal);
      if(signal.aborted) return;
      setMembers([...roles].map(([user_id,role])=>{
        const person = people.data?.find(p=>p.id===user_id);
        return {user_id,role,name:user_id===userId?'Вы':[person?.first_name,person?.last_name].filter(Boolean).join(' ') || 'Участник'};
      }));
    }
    void load();
    return ()=>controller.abort();
  },[id,userId,teamRevision]);

  useEffect(()=>{
 if(enabled&&tab==='discussion'&&project)void call('seen',{project:id}).catch(()=>{})
 },[tab,project,id])
 if(failed || !project) return <main className="workspace p-8">
    <Link to="/projects">← К проектам</Link>
    <p role="status" className="mt-8">{failed?'Не удалось открыть проект. Проверьте подключение и доступ.':'Открываем проект…'}</p>
  </main>;
  const owner=project.owner_id===userId;
  const canLeave=enabled&&!owner&&!memberError&&members.some(member=>member.user_id===userId&&member.role!=='owner');
  const openLeave=()=>{if(canLeave&&!leavingLock.current){setLeaveError('');setLeaveOpen(true)}};
  async function leave(){
    if(!canLeave||!leaveOpen||leavingLock.current)return;
    leavingLock.current=true;setLeaving(true);setLeaveError('');
    try{
      const {data,error}=await supabase.rpc('edu_leave_project',{project_id:id}).abortSignal(AbortSignal.timeout(15000));
      if(error||data!==true)throw new Error();
      setLeaveOpen(false);navigate('/projects',{replace:true});
    }catch{
      setLeaveError('Выход не подтверждён. Обновите страницу и проверьте доступ.');
    }finally{
      leavingLock.current=false;setLeaving(false);
    }
  }
  const leaveAction=canLeave?<button className="edu-chat-danger__trigger edu-project-leave-trigger" type="button" disabled={leaving} onClick={openLeave}><LogOut size={17} aria-hidden="true"/> Выйти из проекта</button>:undefined;
  const percent=counts?.total ? Math.round(counts.done/counts.total*100) : 0;
  const team = <div className="roster">
    {memberError ? <p role="alert">Не удалось получить состав команды.</p> :
      members.map(member=>{ const contribution=contributions.rows.find(row=>row.user_id===member.user_id); return <div key={member.user_id}><Users size={18}/><b>{member.name}</b>
        {member.role==='owner' && <Crown color="#ffbc3f" size={16}/>}
        <span>{member.role==='owner'?'Руководитель':member.role==='moderator'?'Модератор':member.role==='mentor'?'Педагог':'Участник'}</span>
        {contribution?.label&&<TeamContributionBadge label={contribution.label}/>}
        {contribution?.assignable&&member.user_id===userId&&tab==='members'&&<TeamContributionEditor
          projectId={id} label={contribution.label} onSave={label=>contributions.updateLabel(userId,label)}/>}
        {enabled && owner && tab==='members' && ['member','moderator'].includes(member.role) &&
          <button className="more" disabled={changing} onClick={()=>assign(member)}>{member.role==='member'?'Сделать модератором':'Снять права'}</button>}
      </div>})}
  </div>;
  return <main className={tab==="discussion"?"workspace project-workspace chatting":"workspace project-workspace"}>

    <div className="project-cover">
      <div>
        <Link to="/projects"><ArrowLeft size={17}/>Назад к проектам</Link>
        <h1>{project.title}</h1>
        <p>{project.description}</p>
        {project.created_at && Number.isFinite(Date.parse(project.created_at)) && <small>Создан {new Date(project.created_at).toLocaleDateString('ru-RU')}</small>}
      </div>
      <ProjectCoverImage id={id} revision={coverRevision} className="project-cover-image"/>
      <section>
        <b>Прогресс проекта</b>
        <strong>{counts?percent+'%':'—'}</strong>
        <div className="meter" role={counts?.total ? 'progressbar' : undefined} aria-label="Выполненные задачи" aria-valuemin={0} aria-valuemax={100} aria-valuenow={counts?.total ? percent : undefined}><div style={{width:percent+'%'}}/></div>
        <p>{counts ? counts.total ? 'Выполнено задач · '+counts.done+' из '+counts.total : 'Задач пока нет' : 'Нет данных о задачах'}</p>
        {owner&&<ProjectCoverEditor id={id} onSaved={()=>setCoverRevision(value=>value+1)}/>}
      </section>
    </div>
    <nav aria-label="Проект">
      {tabs.map(([key,label])=><button key={key} aria-pressed={tab===key} onClick={()=>select(key)}>{label}</button>)}
      {enabled&&<><button aria-pressed={tab==='activity'} onClick={()=>select('activity')}>Активность</button>
        <button aria-pressed={tab==='defense'} onClick={()=>select('defense')}>Защита</button></>}
      <button className="open-chat" aria-pressed={tab==='discussion'} onClick={()=>select(tab==='discussion'?'overview':'discussion')}>
        <MessageSquare size={18}/>{tab==='discussion'?'К обзору':'Открыть чат'}
      </button>
    </nav>
    <div className={'project-panels '+(tab==='overview'?'all-panels':'')}>
      {enabled&&(tab==='activity'||tab==='defense')&&<ProjectJournal key={tab} id={id} owner={owner} defense={tab==='defense'}/>}
      <section className="board" hidden={tab!=='tasks' && tab!=='overview'}>
        <TaskList projectId={id} isOwner={owner} userId={userId} onCounts={setCounts}
          assignmentEnabled={contributions.ready} members={members.map(m=>{
            const contribution=contributions.rows.find(row=>row.user_id===m.user_id);
            return {id:m.user_id,name:m.name,assignable:contribution?.assignable===true,label:contribution?.label??null};
          })}/>
      </section>
      <section className="project-team" hidden={tab!=='members' && tab!=='overview'}>
        <h2>Команда проекта <small>{memberError?'':members.length}</small></h2>{team}
        {tab==='members'&&<button type="button" className="more" onClick={()=>refreshTeam(value=>value+1)}>Обновить команду</button>}
        {tab==='overview' ? <button className="more" onClick={()=>select('members')}>К команде <ArrowRight size={16}/></button> :
          (owner || (enabled && members.some(m=>m.user_id===userId && m.role==='moderator'))) && <InviteMember projectId={id}/>}
        {tab==='members'&&leaveAction}
        {enabled&&owner&&tab==='members'&&<ProjectMentorQueue project={id}/>}
        {enabled && tab==='members' && <p>Руководитель назначает и снимает модераторов. Приглашать могут руководитель и модераторы проекта.</p>}
        {roleError && <p role="alert">Не удалось изменить роль. Обновите состав команды.</p>}

      </section>
      <section className="project-files" hidden={tab!=='files' && tab!=='overview'}>
        <h2><Files size={20}/> Материалы проекта</h2>
        <FileList projectId={id} userId={userId}/>
      </section>
      {enabled && tab==='overview' && <section className="project-activity"><ProjectJournal id={id} owner={owner} defense={false}/></section>}
      {(visitedChat || tab==='discussion') && <div hidden={tab!=='discussion'}>
        <Discussion projectId={id} userId={userId} title={project.title} team={<>{team}{Object.entries(chatTeachers).filter(([uid])=>!members.some(member=>member.user_id===uid)).map(([uid,name])=><p key={uid}>{name} · педагог</p>)}</>}
          names={{...chatTeachers,...Object.fromEntries(members.map(m=>[m.user_id,m.name]))}} select={select} leaveAction={leaveAction}/>
      </div>}
    </div>
    <dialog ref={leaveRef} className="edu-project-leave-dialog" aria-label="Выход из проекта" onCancel={event=>{event.preventDefault();if(!leaving)setLeaveOpen(false)}} onClose={()=>setLeaveOpen(false)}>
      <div className="edu-chat-confirm" aria-busy={leaving}>
        <div className="edu-chat-confirm-icon"><LogOut size={21} aria-hidden="true"/></div>
        <h3>Выйти из проекта?</h3>
        <p>Вы потеряете доступ к чату, задачам и материалам проекта «{project.title}». Переписка и данные проекта останутся у команды.</p>
        {leaveError&&<p className="edu-chat-action-error" role="alert">{leaveError}</p>}
        {leaving&&<p role="status">Подтверждаем выход…</p>}
        <div className="edu-project-leave-actions">
          <button type="button" className="edu-chat-action-cancel" disabled={leaving} onClick={()=>setLeaveOpen(false)}>Отмена</button>
          <button type="button" className="edu-chat-danger__both" disabled={leaving||!canLeave} onClick={()=>void leave()}>Выйти из проекта</button>
        </div>
      </div>
    </dialog>
  </main>;
}



