import { useNavigationOrigin } from '../lib/navigationOrigin';
import React, { useEffect, useState } from 'react';
import { myProjects, type Project } from '../lib/projects';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { Plus, FolderOpen, ArrowLeft, Search, Trophy } from 'lucide-react'; // импортируем иконку стрелки
import ProjectCard from '../components/ProjectCard';
import {MentorJoinForm,useProjectSupervisor} from '../components/ProjectMentorRequests';
import Footer from '../components/Footer';
import './project-directory.css';

const ProjectsPage: React.FC = () => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const userId = useOutletContext<string>();
  const supervisor=useProjectSupervisor(userId);
  const [failed,setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [params,setParams]=useSearchParams();
  const rawRole=params.get('role');
  const role=rawRole==='owner'||rawRole==='mentor'?rawRole:'all';
  const setRole=(next:'all'|'owner'|'mentor')=>setParams(next==='all'?{}:{role:next},{replace:true});
  const isMentor=(project:Project)=>project.mine?.some(m=>m.role==='mentor')===true;
  const fromHome = useNavigationOrigin() === 'home';

  useEffect(()=>{
    const controller = new AbortController();
    myProjects(userId).abortSignal(controller.signal).then(({data,error})=>{
      if(controller.signal.aborted) return;
      setFailed(Boolean(error));
      setProjects(data ?? []);
      setLoading(false);
    });
    return ()=>controller.abort();
  },[userId]);
  const visible = projects.filter(project =>
    (role==='all'||(role==='owner'?project.owner_id===userId:isMentor(project))) &&
    [project.title, project.description].some(value => value?.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru')))
  );
  return (
    <div className="edu-project-library">
      <section className="edu-project-library__hero">
        <div className="edu-project-library__wrap">
          <Link className="edu-project-library__back" to={fromHome ? '/' : '/cabinet'}>
            <ArrowLeft size={17} aria-hidden="true"/>{fromHome ? 'На главную' : 'Назад в кабинет'}
          </Link>
          <div className="edu-project-library__heading">
            <div><small>Командная работа</small><h1>Мои проекты</h1><p>Продолжите исследование, откройте задачи команды или начните свой проект.</p></div>
            <div className="edu-project-library__actions"><Link className="edu-project-library__new edu-project-library__competitions" to="/competitions"><Trophy size={19} aria-hidden="true"/>Конкурсы</Link><Link className="edu-project-library__new edu-project-library__competitions" to="/competitions?view=gallery">Витрина проектов</Link><Link className="edu-project-library__new edu-project-library__competitions" to="/competitions?view=outcomes">Итоги конкурсов</Link>{supervisor===false&&<Link className="edu-project-library__new" to="/projects/create"><Plus size={19} aria-hidden="true"/>Создать проект</Link>}</div>
          </div>
        </div>
      </section>
      <main className="edu-project-library__wrap edu-project-library__content">
        <div className="edu-project-library__toolbar edu-project-library__toolbar--roles">
          <div className="edu-project-library__role-tabs" aria-label="Фильтр проектов" role="group">
            <button type="button" aria-pressed={role==='all'} onClick={()=>setRole('all')}>Все проекты</button>
            <button type="button" aria-pressed={role==='owner'} onClick={()=>setRole('owner')}>Я руководитель</button>
            <button type="button" aria-pressed={role==='mentor'} onClick={()=>setRole('mentor')}>Я педагог</button>
          </div>
          <label><Search size={18} aria-hidden="true"/><input type="search" aria-label="Поиск по моим проектам"
            placeholder="Поиск по моим проектам" value={query} onChange={e=>setQuery(e.target.value)}/></label>
        </div>
        {supervisor===true&&<details className="edu-project-library__join"><summary>Подключиться по ID проекта</summary><MentorJoinForm/></details>}
        {loading ? <p className="edu-project-library__empty" role="status">Загружаем проекты…</p> :
          failed ? <p className="edu-project-library__empty" role="alert">Не удалось загрузить проекты. Обновите страницу.</p> :
          !visible.length ? <div className="edu-project-library__empty">
            <FolderOpen size={28} aria-hidden="true"/>
            <h2>{role==='mentor'&&!query.trim()?'Нет проектов, где вы педагог':projects.length?'Подходящих проектов нет':'У вас пока нет проектов'}</h2>
            {(projects.length||role!=='all') ? <button type="button" onClick={()=>{setQuery('');setRole('all')}}>Все проекты</button> :
              supervisor===false?<Link className="edu-project-library__new" to="/projects/create">Создать первый проект</Link>:<p>Чтобы курировать работу, запросите подключение по ID проекта.</p>}
          </div> :
          <section aria-label={role==='mentor'?'Назначено для курирования':'Список проектов'}>
            {role==='mentor'&&<h2 className="edu-project-library__section-title">Назначено для курирования</h2>}
            <ul className="edu-project-library__grid">
              {visible.map(project => <li key={project.id}><ProjectCard project={project}/></li>)}
            </ul>
          </section>}
      </main>
      <Footer />
    </div>
  );
};
export default ProjectsPage;
