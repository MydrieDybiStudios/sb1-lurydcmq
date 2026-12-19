import {call,enabled} from '../lib/connected';
import Signals from '../components/Signals';
import CabinetHeader from '../components/CabinetHeader';
import type {User as Account} from '@supabase/supabase-js';
import type {Event as CalendarEvent} from '../types/event';
import {myProjects, type Project} from '../lib/projects';
import StudyOverview from '../components/StudyOverview';
import StudyLeaderboard from '../components/StudyLeaderboard';
import type {Course} from '../types/course';
// src/pages/Cabinet.tsx
import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import Footer from "../components/Footer";
import CoursesSection from "../components/CoursesSection";
import AchievementsSection from "../components/AchievementsSection";
import CourseModal from "../components/CourseModal";
import MentorWorkspace from '../components/MentorWorkspace';
import {useProjectSupervisor} from '../components/ProjectMentorRequests';
import {TeacherOffice,TeacherProjectStats} from './ContestOffice';
const JuryCabinet=React.lazy(()=>import('./Competitions'));
import '../components/mentor-access.css';

import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ChevronRight, Award, BookOpen, Calendar, FolderOpen
} from "lucide-react";
import {usePrograms} from "../lib/programs";
import { directions } from "../data/directionsData";
import DirectionSelector from "../components/DirectionSelector";
import ProjectCard from "../components/ProjectCard";

// Импортируем круглый логотип
import logo from "../logos/logo.png";

interface ProfileData {
  first_name: string;
  last_name: string;
  class_num: number;
  class_range: "1-8" | "8-11";
  avatar_url: string | null;
  direction?: string | null;
}

const Cabinet: React.FC<{onLogin:()=>void;onRegister:()=>void}> = ({onLogin,onRegister}) => {
  const [user, setUser] = useState<Account|null>(null);
  const {courses:coursesData,state:source,retry}=usePrograms(Boolean(user));
  const [mentorAccount,setMentorAccount]=useState<string|null>(null);
  const [contestAccess,setContestAccess]=useState<{account:string;jury:boolean;teacher:boolean}|null>(null);
  const accountId=user?.id;
  const supervisor=useProjectSupervisor(accountId??'');
  const mentorActive=Boolean(accountId&&(mentorAccount===accountId||supervisor===true));
  useEffect(()=>{
    if(!enabled||!accountId)return;
    const controller=new AbortController();
    supabase.rpc('edu_mentor_affiliation_status').abortSignal(AbortSignal.any([controller.signal,AbortSignal.timeout(8000)])).then(({data,error})=>{
      if(!controller.signal.aborted)setMentorAccount(!error&&data?.active===true&&data?.school_student!==true?accountId:null);
    },()=>{if(!controller.signal.aborted)setMentorAccount(null);});
    supabase.rpc('edu_contest_role').abortSignal(AbortSignal.any([controller.signal,AbortSignal.timeout(8000)])).then(({data,error})=>{
      if(!controller.signal.aborted)setContestAccess(!error?{account:accountId,jury:data?.jury===true,teacher:data?.teacher===true}:null);
    },()=>{if(!controller.signal.aborted)setContestAccess(null);});
    return()=>controller.abort();
  },[accountId]);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [projectError,setProjectError] = useState(false);
  const [eventError,setEventError] = useState(false);
  const [bookmark,setBookmark] = useState<{courseId:number;index:number}|null>(null);
  const [isCourseModalOpen, setIsCourseModalOpen] = useState(false);
  const {hash,search} = useLocation();
  const canJudge=Boolean(user&&contestAccess?.account===user.id&&contestAccess.jury);
  const canTeach=Boolean(user&&contestAccess?.account===user.id&&contestAccess.teacher);
  const cabinetTab=hash==='#jury-office'&&canJudge?'jury':hash==='#teacher-office'&&mentorActive?'teacher':hash==='#leaderboard'?'leaderboard':'overview';
  const courseFromNotice = new URLSearchParams(search).get('course');
  const openedNoticeCourse = React.useRef<string | null>(null);
  useEffect(() => {
    if (!courseFromNotice) { openedNoticeCourse.current=null; return; }
    if (loading || !user || openedNoticeCourse.current === courseFromNotice) return;
    const course = coursesData.find(c=>String(c.id)===courseFromNotice);
    if (!course) return;
    openedNoticeCourse.current=courseFromNotice;
    setSelectedCourse(course);
    setIsCourseModalOpen(true);
  }, [courseFromNotice,coursesData,loading,user]);
  useEffect(() => {
    if (!user) return;
    if (hash === '#courses' || hash === '#achievements') document.getElementById(hash.slice(1))?.scrollIntoView();
    else if (!hash) window.scrollTo({top:0,behavior:"instant"});
  }, [hash,user]);
  const [isDirectionModalOpen, setIsDirectionModalOpen] = useState(false);
  const [upcomingEvents, setUpcomingEvents] = useState<CalendarEvent[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]); // состояние для проектов
  const navigate = useNavigate();

  // Функция загрузки предстоящих мероприятий
  const fetchUpcomingEvents = React.useCallback(async () => {
    if (!user) {
      setUpcomingEvents([]);
      return;
    }

    const { data: regs, error: regError } = await supabase
      .from('event_registrations')
      .select('event_id')
      .eq('user_id', user.id);

    setEventError(Boolean(regError));
    if (regError) {
      console.error('Ошибка получения регистраций:', regError);
      return;
    }

    if (!regs || regs.length === 0) {
      setUpcomingEvents([]);
      return;
    }

    const eventIds = regs.map(r => r.event_id);
    const now = new Date().toISOString();

    const { data: events, error: eventsError } = await supabase
      .from('events')
      .select('*')
      .in('id', eventIds)
      .gt('start_time', now)
      .order('start_time', { ascending: true })
      .limit(3);

    setEventError(Boolean(eventsError));
    if (eventsError) {
      console.error('Ошибка получения мероприятий:', eventsError);
      return;
    }

    setUpcomingEvents(events || []);
  }, [user]);

  // Функция загрузки проектов
  const fetchProjects = React.useCallback(async () => {
    if (!user) {
      setProjects([]);
      return;
    }

    const {data,error} = await myProjects(user.id).limit(3);
    setProjectError(Boolean(error));
    if (error) {
      console.error('Ошибка загрузки проектов:', error);
      return;
    }
    setProjects(data || []);
  }, [user]);

  const [profileError, setProfileError] = useState(false);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_, session) => {
      setUser(session?.user ?? null);
      if (!session) {
        setBookmark(null);
        setSelectedCourse(null);
        setProjects([]);
        setUpcomingEvents([]);
        const direction = localStorage.getItem('preferredDirection');
        setProfile(direction ? { direction } as ProfileData : null);
        setIsAdmin(false);
        setLoading(false);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = user?.id;
  const positionQueue=React.useRef(Promise.resolve());
  const [positionError,showPositionError]=useState(false);
  useEffect(()=>{
    setBookmark(null);
    showPositionError(false);
    if(!enabled || !userId)return;
    let live=true;
    call<{courseId:number;index:number}|null>('position',{}).then(position=>{
      if(live) setBookmark(current=>current??position);
    }).catch(()=>{if(live)showPositionError(true)});
    return ()=>{live=false};
  },[userId]);
  function remember(courseId:number,index:number){
    setBookmark({courseId,index});
    if(!enabled||!userId)return;
    positionQueue.current=positionQueue.current.then(async()=>{
      await call('position',{user:userId,courseId,index});
      showPositionError(false);
    }).catch(()=>showPositionError(true));
  }
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setProfile(null);
    setProfileError(false);
    setIsAdmin(false);
    // Keep database calls outside the auth callback to avoid waiting on its lock.
    void (async()=>{
      const read=()=>supabase.from('profiles').select('*').eq('id',userId).abortSignal(signal).maybeSingle();
      try {
        let result=await read();
        if(!result.error&&!result.data&&!signal.aborted){
          const {data:{user:current},error:authError}=await supabase.auth.getUser();
          if(authError||current?.id!==userId||signal.aborted)throw new Error('Нет действующего сеанса');
          const name=typeof current.user_metadata.name==='string'?current.user_metadata.name.trim().slice(0,120):'';
          const [first_name='',...surname]=name.split(/\s+/);
          const created=await supabase.from('profiles').upsert({id:userId,first_name,last_name:surname.join(' '),class_num:1,class_range:'1-8'},
            {onConflict:'id',ignoreDuplicates:true}).abortSignal(signal);
          if(created.error)throw created.error;
          result=await read();
        }
        if(result.error||!result.data)throw new Error('Профиль недоступен');
        if(!signal.aborted)setProfile(result.data);
      } catch {
        if(!signal.aborted)setProfileError(true);
      } finally {
        if(!signal.aborted)setLoading(false);
      }
    })();
    supabase.rpc('is_admin').abortSignal(signal).then(({data, error}) => {
      if (!signal.aborted && !error) setIsAdmin(Boolean(data));
    });
    return () => controller.abort();
  }, [userId]);
  // Отдельный эффект для загрузки мероприятий при изменении user
  useEffect(() => {
    if (user) {
      fetchUpcomingEvents();
    } else {
      setUpcomingEvents([]);
    }
  }, [user, fetchUpcomingEvents]);

  // Отдельный эффект для загрузки проектов при изменении user
  useEffect(() => {
    if (user) {
      fetchProjects();
    } else {
      setProjects([]);
    }
  }, [user, fetchProjects]);

  const handleDirectionSelect = async (directionId: string) => {
    if (user) {
      const { error } = await supabase
        .from('profiles')
        .update({ direction: directionId })
        .eq('id', user.id).select('id').single();
      if (error) {
        throw new Error('Не удалось сохранить направление. Повторите попытку.');
      }
      setProfile(prev => prev ? { ...prev, direction: directionId } : { direction: directionId } as ProfileData);
    } else {
      localStorage.setItem('preferredDirection', directionId);
      setProfile(prev => prev ? { ...prev, direction: directionId } : { direction: directionId } as ProfileData);
    }
  };

  const handleStartCourse = (courseId: number, index = 0) => {
    const course = coursesData.find((c) => c.id === courseId);
    if (course) {
      remember(courseId,Math.max(0,Math.min(index,course.lessons.length-1)));
      setSelectedCourse(course);
      setIsCourseModalOpen(true);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-50 to-gray-100">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-yellow-400 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600 font-medium">Загружаем ваш личный кабинет...</p>
        </div>
      </div>
    );
  }

  if (profileError && user) return (
    <main role="alert" className="p-10 text-center">
      Не удалось загрузить профиль.
      <button className="mx-4 underline" onClick={() => window.location.reload()}>Повторить</button>
      <button className="underline" onClick={() => navigate('/')}>На главную</button>
    </main>
  );

  return (
    <div className="desk min-h-screen flex flex-col">
      <CabinetHeader user={user} profile={profile} isAdmin={isAdmin} />
      {user && <aside aria-label="Связь и наставничество" className="edu-cabinet-tools">
        <span>Связь и наставничество</span><Signals recent id={user.id}/>
      </aside>}

      {/* Основной контент */}
      <main className="flex-grow">
        {user && <nav className="edu-cabinet-learning-nav" aria-label="Учёба в кабинете">
          <Link to="/cabinet" aria-current={cabinetTab==='overview'?'page':undefined}>Обзор</Link>
          <Link to="/cabinet#courses" aria-current={hash==='#courses'?'location':undefined}>Курсы</Link>
          <Link to="/cabinet#leaderboard" className="edu-learning-leaderboard-link" aria-current={cabinetTab==='leaderboard'?'page':undefined}>Учебный рейтинг</Link>
          {mentorActive&&<Link to="/cabinet#teacher-office" aria-current={cabinetTab==='teacher'?'page':undefined}>Кабинет педагога</Link>}
          {canJudge&&<Link to="/cabinet#jury-office" aria-current={cabinetTab==='jury'?'page':undefined}>Кабинет жюри</Link>}
        </nav>}
        {user && cabinetTab==='teacher' ? <><section className="mt-6 edu-cabinet-section"><MentorWorkspace accountId={user.id} embedded/></section>{canTeach&&<TeacherOffice key={user.id} embedded/>}</> :
         user && cabinetTab==='jury' ? <JuryCabinet key={user.id} mode="jury" embedded/> :
         user && cabinetTab==='leaderboard' ? <StudyLeaderboard key={user.id}/> : user ? (
          <div className="relative z-10">
            
              <>
                <StudyOverview courses={!mentorActive&&!profile?.direction?[]:coursesData} key={user.id} userId={user.id} direction={mentorActive?null:profile?.direction}
                  projects={projects} events={upcomingEvents} eventError={eventError} projectError={projectError}
                  bookmark={bookmark} start={handleStartCourse} modalOpen={isCourseModalOpen}/>
                {positionError && <p role="status" className="desk-signals">Не удалось синхронизировать номер урока.</p>}
                <section id="courses" className="mb-16">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8">
                    <div>
                      <h2 className="text-3xl md:text-4xl font-bold text-gray-800 mb-2 flex items-center">
                        <BookOpen className="w-8 h-8 mr-3 text-yellow-500" />
                        Мои курсы
                      </h2>
                      {mentorActive&&<p className="text-gray-600 ml-11">Все направления доступны наставнику.</p>}
                      {!mentorActive&&profile?.direction && (
                        <p className="text-gray-600 ml-11">
                          Направление: <span className="font-semibold text-yellow-600 bg-yellow-50 px-3 py-1 rounded-full">
                            {directions.find(d => d.id === profile.direction)?.name || profile.direction}
                          </span>
                        </p>
                      )}
                    </div>
                    {!mentorActive&&<button
                      onClick={() => setIsDirectionModalOpen(true)}
                      className="mt-3 sm:mt-0 bg-black hover:bg-gray-900 text-yellow-400 px-5 py-2 rounded-lg font-medium transition-all duration-200 flex items-center group"
                    >
                      Сменить направление
                      <ChevronRight className="w-4 h-4 ml-1 group-hover:translate-x-1 transition-transform" />
                    </button>}
                  </div>
                  {source==='offline' && <p role="status" className="mb-4">Показана встроенная версия программ. <button className="underline" onClick={retry}>Обновить</button></p>}
                  {source==='loading'?<p role="status">Загружаем программы…</p>:<CoursesSection key={mentorActive?'mentor':profile?.direction??'all'} selectedDirection={profile?.direction} mentor={mentorActive} coursesData={coursesData}
                    onStartCourse={handleStartCourse}
                  />}
                </section>

                <section id="achievements" className="relative edu-cabinet-achievements">
                  <h2 className="text-3xl md:text-4xl font-bold text-gray-800 mb-8 flex items-center edu-cabinet-award-title">
                    <Award className="w-8 h-8 mr-3 text-yellow-500" />
                    Мои достижения
                  </h2>
                  <AchievementsSection key={user.id} userId={user.id} paused={isCourseModalOpen} courseIds={coursesData.map(course=>course.id)}/>
                </section>

                {/* Виджет предстоящих мероприятий */}
                <section id="my-events" className="mt-12 edu-cabinet-section">
                  <div className="flex items-center justify-between mb-6">
                    <h2 className="text-3xl md:text-4xl font-bold text-gray-800 flex items-center edu-cabinet-events-title">
                      <Calendar className="w-8 h-8 mr-3 text-yellow-500" />
                      Мои мероприятия
                    </h2>
                  </div>

                  {upcomingEvents.length === 0 ? (
                    <div className="bg-gray-100 rounded-xl p-8 text-center">
                      <p className="text-gray-500">У вас пока нет запланированных мероприятий</p>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        {upcomingEvents.map((event) => (
                          <div
                            key={event.id}
                            className="bg-white rounded-xl shadow-md overflow-hidden border border-gray-200 hover:shadow-xl transition cursor-pointer"
                            onClick={() => navigate(`/events/${event.id}`)}
                          >
                            <div className="p-5">
                              <div className="flex justify-between items-start mb-2">
                                <span className="bg-yellow-100 text-yellow-800 text-xs font-semibold px-2.5 py-0.5 rounded">
                                  {new Date(event.start_time).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}
                                </span>
                                <span className="text-xs text-gray-500">
                                  {new Date(event.start_time).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              </div>
                              <h3 className="font-bold text-lg mb-2 line-clamp-2">{event.title}</h3>
                              {event.speaker_name && (
                                <p className="text-sm text-gray-600 mb-3">{event.speaker_name}</p>
                              )}
                              <div className="flex justify-between items-center">
                                <span className="text-xs text-gray-500">
                                  {event.format === 'online' ? 'Онлайн' : 'Очно'}
                                </span>
                                <button className="text-yellow-600 hover:text-yellow-700 text-sm font-medium">
                                  Подробнее →
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                  <footer><button type="button" onClick={() => navigate('/events')}>Все мероприятия <ChevronRight size={17}/></button></footer>
                </section>

                {mentorActive?<section className="mt-12 edu-cabinet-section" id="mentor-cabinet">
                  <div className="flex items-center justify-between mb-6"><h2 className="text-3xl md:text-4xl font-bold text-gray-800 flex items-center edu-cabinet-projects-title"><FolderOpen className="w-8 h-8 mr-3 text-yellow-500" aria-hidden="true"/>Кабинет педагога</h2></div>
                  <MentorWorkspace key={user.id} accountId={user.id} embedded/>
                  {canTeach&&<TeacherProjectStats key={'teacher-'+user.id}/>}
                </section>:canTeach?<TeacherProjectStats key={user.id}/>:<section className="mt-12 edu-cabinet-section">
                  <div className="flex items-center justify-between mb-6">
                    <h2 className="text-3xl md:text-4xl font-bold text-gray-800 flex items-center edu-cabinet-projects-title">
                      <FolderOpen className="w-8 h-8 mr-3 text-yellow-500" />
                      Мои проекты
                    </h2>
                  </div>

                  {projects.length === 0 ? (
                    <div className="bg-gray-100 rounded-xl p-8 text-center">
                      <p className="text-gray-500">У вас пока нет проектов</p>
                      <button
                        onClick={() => navigate('/projects/create')}
                        className="mt-4 bg-yellow-500 hover:bg-yellow-600 text-black font-medium py-2 px-6 rounded-lg transition"
                      >
                        Создать проект
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      {projects.map(project => (
                        <ProjectCard key={project.id} project={project} />
                      ))}
                    </div>
                  )}
                  <footer><button type="button" onClick={() => navigate('/projects')}>Все проекты <ChevronRight size={17}/></button></footer>
                </section>}
              </>
          </div>
        ) : (
          <div className="max-w-md mx-auto bg-white rounded-2xl shadow-2xl overflow-hidden transform transition-all hover:scale-105 duration-300">
            <div className="bg-gradient-to-r from-yellow-400 to-yellow-500 p-6 text-center">
              <img src={logo} alt="Югра.Нефть" className="w-20 h-20 rounded-full border-4 border-white shadow-xl mx-auto mb-4" />
              <h2 className="text-2xl font-bold text-black">Доступ ограничен</h2>
            </div>
            <div className="p-8 text-center">
              <p className="text-gray-600 mb-6">
                Для доступа к курсам, достижениям и личному кабинету необходимо войти или зарегистрироваться.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <button type="button" onClick={onLogin} className="bg-black hover:bg-gray-900 text-yellow-400 font-semibold py-3 px-6 rounded-lg transition transform hover:scale-105">
                  Войти
                </button>
                <button type="button" onClick={onRegister} className="border-2 border-black hover:bg-black hover:text-yellow-400 text-black font-semibold py-3 px-6 rounded-lg transition transform hover:scale-105">
                  Регистрация
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      <Footer />

      {isCourseModalOpen && selectedCourse && <CourseModal initialLesson={bookmark?.index ?? 0}
        onLessonChange={index=>remember(selectedCourse.id,index)} isOpen={isCourseModalOpen} onClose={() => setIsCourseModalOpen(false)} course={selectedCourse} />}
      {isDirectionModalOpen && <DirectionSelector
        isOpen={isDirectionModalOpen}
        onClose={() => setIsDirectionModalOpen(false)}
        onSelect={handleDirectionSelect}
        currentDirection={profile?.direction || undefined}
      />}
    </div>
  );
};

export default Cabinet;






