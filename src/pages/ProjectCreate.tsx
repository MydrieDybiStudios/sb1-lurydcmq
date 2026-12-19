import { ArrowLeft } from 'lucide-react';
import './project-create.css';
import React, { useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import {useProjectSupervisor} from '../components/ProjectMentorRequests';
import { supabase } from '../lib/supabaseClient';
import { enabled } from '../lib/connected';
import { ProjectCoverPicker } from '../components/ProjectCoverMedia';
import { saveCover } from '../lib/projectCover';

const ProjectCreate: React.FC = () => {
  const navigate = useNavigate();
  const userId=useOutletContext<string>();
  const supervisor=useProjectSupervisor(userId);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cover,setCover]=useState<File|null>(null);

  const [createdId, setCreatedId] = useState<string | null>(null);
  const request = useRef<{ id: string; title: string; description: string }>();
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading||supervisor!==false) return;
    if (!title.trim()) {
      setError('Введите название проекта.');
      return;
    }
    setError('');
    setLoading(true);
    let projectId = createdId;
    async function finish(id:string){
      if(cover){
        try{await saveCover(id,cover);}
        catch(e){setError('Проект уже создан. '+(e instanceof Error?e.message:'Обложка не сохранена.'));return;}
      }
      navigate('/projects/'+id,{replace:true});
    }
    try {
      if (enabled && !projectId) {
        const name = title.trim();
        const details = description.trim();
        if (request.current?.title !== name || request.current.description !== details)
          request.current = {id: crypto.randomUUID(), title: name, description: details};
        const { data, error } = await supabase.rpc('edu_create_project', {
          request_id: request.current.id, project_title: name, project_description: details,
        }).abortSignal(AbortSignal.timeout(15000));
        if (error || !data) {
          setError('Создание не подтверждено. Повторите с теми же данными или проверьте список проектов.');
          return;
        }
        projectId=data as string;
        setCreatedId(projectId);
      }
      if(enabled && projectId){await finish(projectId);return;}
      const {data:{user}, error: authError} = await supabase.auth.getUser();
      if (authError || !user) {
        setError('Не удалось подтвердить вход. Проверьте подключение и повторите попытку.');
        return;
      }
      if (!projectId) {
        const {data, error: createError} = await supabase.from('projects')
          .insert({title:title.trim(), description:description.trim(), owner_id:user.id})
          .select('id').single();
        if (createError || !data) {
          setError(createError?.code === '42501' ? 'Недостаточно прав для создания проекта.' :
            'Не удалось подтвердить создание. Проверьте список проектов перед повторной отправкой.');
          return;
        }
        projectId = data.id as string;
        setCreatedId(projectId);
      }
      // Some installations populate the owner in a trigger. Never overwrite an existing role.
      const membership = () => supabase.from('project_members').select('role')
        .eq('project_id',projectId).eq('user_id',user.id).maybeSingle();
      let result = await membership();
      if (!result.error && !result.data) {
        const {error: memberError} = await supabase.from('project_members')
          .insert({project_id:projectId,user_id:user.id,role:'owner'});
        if (memberError && memberError.code !== '23505') throw memberError;
        result = await membership();
      }
      if (result.error || result.data?.role !== 'owner') throw new Error('membership');
      await finish(projectId);
    } catch {
      setError(projectId ? 'Проект создан, но роль владельца не подтверждена. Повторите проверку без создания копии.' :
        'Проверьте подключение и список проектов перед повторной отправкой.');
    } finally {
      setLoading(false);
    }
  };
  if(supervisor!==false)return <main className="edu-create-project"><p role="status">{supervisor?'Педагог подключается к существующему проекту по ID.':'Проверяем право создания проекта…'}</p><Link to="/projects">К моим проектам</Link></main>;
  return (
    <main className="edu-create-project">
      <div className="edu-create-project__layout">
        <div className="edu-create-project__lead">
          <Link className="edu-create-project__back" to="/projects"><ArrowLeft size={17} aria-hidden="true"/>К проектам</Link>
          <h1>Создать новый проект</h1>
          <p>Дайте проекту название. Задачи, команду и материалы можно добавить после создания.</p>
        </div>
        <form onSubmit={handleSubmit} className="edu-create-project__card">
          <label>Название проекта
            <input type="text" disabled={!!createdId || loading} maxLength={160} value={title}
              onChange={(e) => setTitle(e.target.value)} required/>
          </label>
          <label>Описание проекта
            <textarea disabled={!!createdId || loading} maxLength={4000} value={description}
              onChange={(e) => setDescription(e.target.value)} rows={4}/>
          </label>
          <ProjectCoverPicker file={cover} onChange={setCover} disabled={loading}/>
          {error && <p role="alert" className="edu-create-project__error">{error}</p>}
          <div className="edu-create-project__actions">
            <button type="button" disabled={loading} onClick={() => navigate('/projects')}>{createdId ? 'К проектам' : 'Отмена'}</button>
            <button type="submit" disabled={loading}>
              {loading ? 'Проверяем…' : createdId ? 'Продолжить' : 'Создать'}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
};

export default ProjectCreate;
