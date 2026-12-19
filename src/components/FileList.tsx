import {useCallback,useEffect,useState} from 'react';
import {Download,Trash2,Upload} from 'lucide-react';
import {supabase} from '../lib/supabaseClient';
import {fetchMedia,media,upload} from '../lib/media';

type FileItem={id:string;file_name:string;file_url:string;file_size:number;uploaded_at:string;user_id:string};
export default function FileList({projectId,userId}:{projectId:string;userId:string}){
  const [files,list]=useState<FileItem[]>([]);
  const [busy,wait]=useState(false);
  const [loading,load]=useState(true);
  const [error,fail]=useState('');
  const reload=useCallback(async()=>{
    const result=await supabase.from('project_files').select('id,file_name,file_url,file_size,uploaded_at,user_id')
      .eq('project_id',projectId).order('uploaded_at',{ascending:false}).abortSignal(AbortSignal.timeout(15000));
    if(result.error)fail('Не удалось загрузить материалы.');
    else list(result.data??[]);
    load(false);
  },[projectId]);
  useEffect(()=>{void reload()},[reload]);
  async function add(event:React.ChangeEvent<HTMLInputElement>){
    const file=event.target.files?.[0];
    event.target.value='';
    if(!file||busy||!media)return;
    wait(true);
    fail('');
    try{
      const path=await upload(file,userId,'project',projectId);
      const {error}=await supabase.from('project_files').insert({
        project_id:projectId,user_id:userId,file_name:file.name,file_url:path,
        file_size:file.size,file_type:path.endsWith('.pdf')?'application/pdf':'image/webp',
      }).select('id').single();
      if(error)throw Error('Файл загружен, но запись о нём не подтверждена. Обновите список перед повтором.');
      await reload();
    }catch(e){fail((e as Error).message)}
    finally{wait(false)}
  }
  async function download(file:FileItem){
    fail('');
    try{
      const url=await fetchMedia(file.file_url);
      const link=document.createElement('a');
      link.href=url;
      link.download=file.file_name;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),5000);
    }catch{fail('Материал недоступен. Проверьте доступ к проекту.')}
  }
  async function remove(file:FileItem){
    if(busy||!confirm('Удалить материал из проекта?'))return;
    wait(true);
    fail('');
    try{
      const result=await supabase.storage.from('edu-private').remove([file.file_url]);
      if(result.error)throw Error('Удаление файла не подтверждено.');
      const {error}=await supabase.from('project_files').delete().eq('project_id',projectId)
        .eq('id',file.id).eq('user_id',userId).select('id').single();
      if(error)throw Error('Не удалось обновить список материалов.');
      await reload();
    }catch(e){fail((e as Error).message)}
    finally{wait(false)}
  }
  return <div>
    {media?<label className="inline-flex items-center gap-2 rounded-lg bg-yellow-400 px-4 py-2 text-black">
      <Upload size={16}/>{busy?'Загрузка…':'Загрузить файл'}<input className="sr-only" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={busy} onChange={add}/>
    </label>:<p>Загрузка станет доступна после подключения приватного хранилища.</p>}
    {error&&<p role="alert" className="mt-2">{error} <button onClick={()=>{fail('');void reload()}}>Обновить список</button></p>}
    {loading?<p>Загрузка материалов…</p>:!files.length&&!error&&<p>Файлов пока нет</p>}
    <ul className="my-3 space-y-2">{files.map(file=><li className="flex items-center justify-between gap-3 rounded-lg border border-slate-500 p-3" key={file.id}>
      <span className="break-all">{file.file_name}<small className="block">{Math.round(file.file_size/1024)} КБ</small></span>
      {(file.file_url.startsWith('project/'+projectId+'/') || file.file_url.startsWith('project-files/'))?<div className="flex gap-3"><button disabled={!media} aria-label={'Скачать '+file.file_name} onClick={()=>download(file)}><Download size={18}/></button>
        {!file.file_url.startsWith('project-files/')&&file.user_id===userId&&<button disabled={!media||busy} aria-label={'Удалить '+file.file_name} onClick={()=>remove(file)}><Trash2 size={18}/></button>}</div>:
        file.file_url.startsWith('https://')&&<a href={file.file_url} aria-label={'Открыть прежнее вложение '+file.file_name} rel="noopener noreferrer" target="_blank"><Download size={18}/></a>}
    </li>)}</ul>
  </div>;
}
