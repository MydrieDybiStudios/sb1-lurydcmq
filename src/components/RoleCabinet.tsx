import {type ReactNode,useEffect,useState} from 'react';
import {Navigate} from 'react-router-dom';
import {isConfigured,supabase} from '../lib/supabaseClient';

type Role='admin'|'jury'|'teacher'|'learner';
type State={role:Role;teacher?:boolean;jury?:boolean};
const paths={teacher:'/competition-teacher',jury:'/competition-jury'};

export default function RoleCabinet({children,required}:{children:ReactNode;required?:'teacher'|'jury'}){
  const [state,setState]=useState<State|'checking'|'error'>(isConfigured?'checking':{role:'learner'});
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    if(!isConfigured)return;
    let live=true; let generation=0; let lastId:string|null|undefined;
    let controller:AbortController|undefined;
    const {data}=supabase.auth.onAuthStateChange((_,session)=>{
      const id=session?.user.id??null;
      if(id===lastId)return;
      lastId=id;
      controller?.abort();
      const current=++generation;
      if(!id){setState({role:'learner'});return;}
      setState('checking');
      const aborter=new AbortController();controller=aborter;
      window.setTimeout(async()=>{
        if(!live||current!==generation)return;
        try{
          const result=await supabase.rpc('edu_contest_role').abortSignal(AbortSignal.any([aborter.signal,AbortSignal.timeout(8000)]));
          if(!live||current!==generation)return;
          if(result.error?.code==='PGRST202'){setState({role:'learner'});return;}
          const role=result.data?.role as Role|undefined;
          if(result.error||!role||!['admin','jury','teacher','learner'].includes(role)){setState('error');return;}
          setState({role,jury:result.data.jury===true,teacher:result.data.teacher===true});
        }catch{if(live&&current===generation)setState('error');}
      },0);
    });
    const timeout=window.setTimeout(()=>{if(live&&lastId===undefined)setState('error');},8000);
    return()=>{live=false;controller?.abort();window.clearTimeout(timeout);data.subscription.unsubscribe();};
  },[attempt]);
  if(state==='checking')return <main className="p-12 text-center" role="status">Открываем кабинет…</main>;
  if(state==='error')return <main className="p-12 text-center"><p role="alert">Не удалось проверить роль.</p><button type="button" onClick={()=>{setState('checking');retry(x=>x+1);}}>Повторить</button></main>;
  if(required){
    if(state.role===required||state[required])return children;
    return <Navigate to={required==='jury'?'/jury-application':'/cabinet'} replace/>;
  }
  return state.role==='jury'||state.role==='teacher'?<Navigate to={paths[state.role]} replace/>:children;
}
