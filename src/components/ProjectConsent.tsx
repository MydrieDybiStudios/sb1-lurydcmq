import { useCallback, useEffect, useId, useState } from 'react';
import { FileCheck2 } from 'lucide-react';
import './project-gallery-consent.css';
import { supabase } from '../lib/supabaseClient';

type Kind = 'publication' | 'display_rights';
type Action = 'status' | 'prepare' | 'accept' | 'withdraw';
export type ProjectConsentStatus = {
  enabled: boolean; eligible: boolean; version?: string | null; title?: string | null; body?: string | null;
  draft_id?: string | null; project_title?: string | null; summary?: string | null;
  current_member?: boolean; accepted: boolean; ready: boolean; can_prepare: boolean;
};
type Props = { purpose: 'publication'; projectId?: string; fallbackSummary?:string; onStatus?: (state: ProjectConsentStatus | null) => void };

async function request(purpose: Kind, action: Action, projectId?: string, state?: ProjectConsentStatus, summary?: string) {
  const { data, error } = await supabase.rpc('edu_project_consent', {
    purpose, action,
    ...(projectId ? { project_id: projectId } : {}),
    ...(action === 'accept' && state?.version ? { version: state.version } : {}),
    ...((action === 'accept' || action === 'withdraw') && state?.draft_id ? { draft_id: state.draft_id } : {}),
    ...(action === 'prepare' ? { publication_summary: summary } : {}),
  }).abortSignal(AbortSignal.timeout(10000));
  if (error) {
    if (action === 'status' && (error.code === 'PGRST202' || error.code === '42883')) return null;
    throw new Error(error.message);
  }
  return data && typeof data.enabled === 'boolean' ? data as ProjectConsentStatus : null;
}

export default function ProjectConsent({ purpose, projectId, fallbackSummary,onStatus }: Props) {
  const [primary, setPrimary] = useState<ProjectConsentStatus | null>(null);
  const [rights, setRights] = useState<ProjectConsentStatus | null>(null);
  const [summary, setSummary] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const scopeId = useId();
  const load = useCallback(async () => {
    const [main, license] = await Promise.all([
      request(purpose, 'status', projectId),
      purpose === 'publication' ? request('display_rights', 'status', projectId) : null,
    ]);
    return { main, license };
  }, [purpose, projectId]);
  useEffect(() => {
    let live = true;
    void load().then(({ main, license }) => {
      if (!live) return;
      setPrimary(main); setRights(license); setSummary(main?.summary ?? ''); onStatus?.(main);
    }).catch(() => { if (live) onStatus?.(null); });
    return () => { live = false; };
  }, [load, onStatus]);

  const accepted=primary?.accepted===true&&rights?.accepted===true;
  const anyAccepted=primary?.accepted===true||rights?.accepted===true;
  const canAccept=Boolean(primary?.eligible&&rights?.eligible&&primary.version&&rights.version&&
    (primary.can_prepare?summary.trim():primary.draft_id));
  async function updateConsent(agree:boolean){
    if(busy||!projectId||!primary||!rights||(agree&&!canAccept))return;
    setBusy(true);setError('');
    try {
      const {data,error}=await supabase.rpc('edu_set_project_publication_consent',{
        project:projectId,agree,existing_draft:primary.draft_id??null,
        publication_version:primary.version??null,rights_version:rights.version??null,
        description:agree&&primary.can_prepare&&summary.trim()!==primary.summary?summary.trim():null,
      }).abortSignal(AbortSignal.timeout(12000));
      if(error||!data?.publication||!data?.rights)throw Error('not saved');
      const next=data.publication as ProjectConsentStatus;
      setPrimary(next);setRights(data.rights as ProjectConsentStatus);setSummary(next.summary??'');onStatus?.(next);
    }catch{setError('Не удалось сохранить согласие. Если описание изменилось, обновите страницу.');}
    finally{setBusy(false);}
  }
  const activeDocuments=primary?.enabled===true&&rights?.enabled===true;
  if(!activeDocuments&&projectId&&fallbackSummary!==undefined)return <GalleryIntent key={projectId} id={projectId} originalSummary={fallbackSummary}/>;
  return <section className="project-gallery-consent" aria-labelledby={scopeId}>
    <h3 id={scopeId} className="flex items-center gap-2 font-semibold">
      <FileCheck2 size={20} aria-hidden="true"/>
      Только витрина проектов
    </h3>
    {purpose === 'publication' && <>
      <p className="mt-1 text-sm">В разделе «Конкурсы → Витрина проектов» будут видны название, краткое описание и балл за защиту. Вложения, контакты и конкурсная заявка останутся закрытыми.</p>
      {primary?.can_prepare && <>
        <label className="mt-2 block text-sm">Описание для размещения
          <textarea rows={3} maxLength={1200} value={summary} readOnly={anyAccepted} disabled={busy} onChange={e=>setSummary(e.target.value)} />
        </label>
      </>}
      {primary?.draft_id && <div className="mt-2 rounded-lg bg-white p-3">
        <strong>{primary.project_title}</strong><p className="whitespace-pre-wrap break-words text-sm">{primary.summary}</p>
      </div>}
    </>}
    {(primary?.enabled||rights?.enabled)&&<details className="my-2">
      <summary className="cursor-pointer underline">Условия публикации и использования</summary>
      {[primary,rights].map((doc,i)=>doc?.enabled&&<div key={i} className="my-2"><strong>{doc.title} · {doc.version}</strong><p className="whitespace-pre-wrap text-sm">{doc.body}</p></div>)}
    </details>}
    <label className="project-gallery-consent__check">
      <input type="checkbox" className="mt-1 !w-auto" checked={accepted} disabled={busy||(!accepted&&!canAccept)} onChange={event=>void updateConsent(event.target.checked)}/>
      <span>Согласен показать эту карточку на витрине <small>необязательно</small></span>
    </label>
    {busy&&<p role="status">Сохраняем согласие…</p>}
    {accepted&&!busy&&<p role="status">{primary?.ready?'Согласие команды получено.':'Ваше согласие сохранено. Остальные авторы подтверждают согласие отдельно.'}</p>}
    {!accepted&&!canAccept&&<p className="text-sm">{!activeDocuments?'Витрина пока не принимает согласия.':primary?.eligible&&rights?.eligible?'Сначала добавьте краткое описание.':'Публикация пока недоступна для этого аккаунта.'}</p>}
    {anyAccepted&&!accepted&&<button type="button" className="subtle" disabled={busy} onClick={()=>void updateConsent(false)}>Отозвать прежнее согласие</button>}
    {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
  </section>;
}

function GalleryIntent({id,originalSummary}:{id:string;originalSummary:string}){
 const [summary,setSummary]=useState(originalSummary.slice(0,600)),[saved,setSaved]=useState<string|null>(null);
 const [busy,setBusy]=useState(false),[ready,setReady]=useState(false),[note,setNote]=useState('');
 const description=summary.trim();
 useEffect(()=>{
  const ctl=new AbortController();
  supabase.rpc('edu_project_gallery_intent',{pid:id}).abortSignal(AbortSignal.any([ctl.signal,AbortSignal.timeout(8000)])).then(({data,error})=>{
   if(ctl.signal.aborted)return;
   if(error){setNote('Не удалось проверить настройку витрины.');return;}
   setReady(true);
   if(data?.intended===true&&typeof data.summary==='string'){setSummary(data.summary);setSaved(data.summary);}
  },()=>{if(!ctl.signal.aborted)setNote('Не удалось проверить настройку витрины.');});
  return()=>ctl.abort();
 },[id]);
 async function save(checked:boolean){
  if(!ready||busy||(!description&&checked))return;
  setBusy(true);setNote('');
  try{
   const {data,error}=await supabase.rpc('edu_project_gallery_intent',{pid:id,intended:checked,description}).abortSignal(AbortSignal.timeout(9000));
   if(error||!data)throw Error('not saved');
   setSaved(data.intended===true?data.summary:null);
   setNote(checked?'Выбор сохранён. Проект пока не опубликован.':'Отметка снята.');
  }catch{setNote('Не удалось сохранить. Проверьте описание и попробуйте ещё раз.');}finally{setBusy(false);}
 }
 return <section className="project-gallery-consent" aria-label="Витрина проектов">
  <h3><FileCheck2 size={19} aria-hidden="true"/> Витрина проектов</h3>
  <p>На витрине будут видны название, краткое описание и балл. Файлы, чат и контакты останутся закрытыми.</p>
  <label>Краткое описание для витрины<textarea rows={2} maxLength={600} value={summary} disabled={busy||!ready} onChange={event=>setSummary(event.target.value)}/></label>
  <label className="project-gallery-consent__check"><input type="checkbox" checked={saved===description} disabled={!ready||busy||!description} onChange={event=>void save(event.target.checked)}/>
   <span>Согласен показать эту карточку на витрине <small>необязательно</small></span>
  </label>
  <p>Отметка не публикует проект. Для публикации нужно согласие команды.</p>
  {saved&&saved!==description&&<button type="button" disabled={busy} onClick={()=>void save(false)}>Снять исходную отметку</button>}
  {note&&<p className="project-gallery-consent__note" role="status">{note}</p>}
 </section>;
}
