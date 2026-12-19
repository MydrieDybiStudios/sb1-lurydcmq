import {useEffect,useState} from 'react';
import {coverAccept,defaultProjectCover,saveCover,useProjectCover,validateCover} from '../lib/projectCover';
import {media} from '../lib/media';
import './project-cover-media.css';
export function ProjectCoverImage({id,revision,className}:{id:string;revision?:number;className?:string}){
 const cover=useProjectCover(id,revision);
 const [bad,setBad]=useState('');
 return <img className={className} src={cover&&bad!==cover?cover:defaultProjectCover} alt=""
  onError={()=>{if(cover&&bad!==cover)setBad(cover);}}/>;
}
export function ProjectCoverPicker({file,onChange,disabled=false}:{file:File|null;onChange:(f:File|null)=>void;disabled?:boolean}){
 const [preview,setPreview]=useState('');
 const [error,setError]=useState('');
 useEffect(()=>{
  if(!file){setPreview('');return;}
  const url=URL.createObjectURL(file);
  setPreview(url);
  return()=>URL.revokeObjectURL(url);
 },[file]);
 return <div className="project-cover-picker">
  <label>Обложка проекта <span>необязательно</span>
   <input type="file" accept={coverAccept} disabled={disabled||!media} onChange={e=>{
    const next=e.currentTarget.files?.[0];e.currentTarget.value='';if(!next)return;
    const message=validateCover(next);setError(message);if(!message)onChange(next);
   }}/>
  </label>
  <small>{media?'JPEG, PNG или WebP · до 8 МБ':'Загрузка изображений пока недоступна.'}</small>
  {error&&<small role="alert">{error}</small>}
  {file&&<div className="project-cover-preview">
   {preview&&<img src={preview} alt="Предпросмотр обложки"/>}<span>{file.name}</span>
   <button type="button" disabled={disabled} onClick={()=>{setError('');onChange(null);}}>Убрать выбранный файл</button>
  </div>}
 </div>;
}
export function ProjectCoverEditor({id,onSaved}:{id:string;onSaved:()=>void}){
 const [open,setOpen]=useState(false);
 const [busy,setBusy]=useState(false);
 const [file,setFile]=useState<File|null>(null);
 const [status,setStatus]=useState('');
 const [failed,setFailed]=useState(false);
 if(!media)return null;
 async function save(){
  if(!file||busy)return;
  setBusy(true);setStatus('');setFailed(false);
  try{await saveCover(id,file);setFile(null);setOpen(false);onSaved();setStatus('Обложка сохранена.');}
  catch(e){setFailed(true);setStatus(e instanceof Error?e.message:'Не удалось сохранить обложку.');}
  finally{setBusy(false);}
 }
 return <div className="project-cover-editor">
  <button type="button" aria-expanded={open} disabled={busy} onClick={()=>{setOpen(!open);setStatus('');if(open)setFile(null);}}>Изменить обложку</button>
  {open&&<div><ProjectCoverPicker file={file} onChange={setFile} disabled={busy}/>
   <button type="button" disabled={busy||!file} onClick={()=>void save()}>{busy?'Сохраняем…':'Сохранить обложку'}</button>
  </div>}
  {status&&<small role={failed?'alert':'status'}>{status}</small>}
 </div>;
}
