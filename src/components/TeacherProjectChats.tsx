import {useEffect,useState} from 'react';
import {Link,useOutletContext,useParams} from 'react-router-dom';
import {MessageSquare} from 'lucide-react';
import {supabase} from '../lib/supabaseClient';
import Discussion from './Discussion';
import '../pages/workspace.css';
import '../pages/project-detail.css';
import './teacher-project-chats.css';

type ProjectChat={project_id:string;title:string;roster:Record<string,string>};
export function useTeacherProjectChats(accountId?:string){
 const [state,set]=useState<{account?:string;data?:ProjectChat[];failed?:boolean}>({});
 useEffect(()=>{
  if(accountId==='')return;
  const controller=new AbortController();
  supabase.rpc('edu_teacher_project_chats').abortSignal(AbortSignal.any([controller.signal,AbortSignal.timeout(9000)])).then(({data,error})=>{
   if(!controller.signal.aborted)set({account:accountId,data:error?undefined:Array.isArray(data)?data:[],failed:Boolean(error)});
  },()=>{if(!controller.signal.aborted)set({account:accountId,failed:true});});
  return()=>controller.abort();
 },[accountId]);
 return state.account===accountId?state:{};
}

export function TeacherChatLinks(){
 const {data}=useTeacherProjectChats();
 if(!data?.length)return null;
 return <div className="teacher-chat-links"><h3><MessageSquare size={19} aria-hidden="true"/>Чаты назначенных проектов</h3>
 <ul>{data.map(row=><li key={row.project_id}><Link to={'/project-conversation/'+row.project_id}>{row.title}</Link></li>)}</ul></div>;
}

export function TeacherProjectChat(){
 const userId=useOutletContext<string>(),{projectId}=useParams();
 const {data,failed}=useTeacherProjectChats(userId);
 const chat=data?.find(row=>row.project_id===projectId);
 if(!data&&!failed)return <main className="p-8" role="status">Проверяем доступ к чату…</main>;
 if(!chat)return <main className="p-8"><p role="alert">Чат не найден или назначение закончилось.</p><Link to="/cabinet#teacher-office">Кабинет педагога</Link></main>;
 return <main className="teacher-chat-page workspace project-workspace chatting"><header><Link to="/cabinet#teacher-office">Кабинет педагога</Link><p>Видны сообщения с момента назначения.</p></header>
 <Discussion key={chat.project_id} projectId={chat.project_id} userId={userId} title={chat.title} names={chat.roster} team={null} select={()=>{}} conversationOnly/>
 </main>;
}
