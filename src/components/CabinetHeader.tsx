import { useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { User as Account } from '@supabase/supabase-js';
import { Menu, X, ChevronRight, BookOpen, User, Compass, LogOut, Map, Book, FileText, Library, Calendar, Settings } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { fetchPersonalMedia, media } from '../lib/media';
import logo from '../logos/logo.png';
import './study.css';

export type CabinetHeaderProfile = { first_name?: string; last_name?: string; class_num?: number; avatar_url?: string | null };
export default function CabinetHeader({user,profile,isAdmin}:{
  user:Account|null;
  profile:CabinetHeaderProfile|null;
  isAdmin:boolean;
}) {
  const route = useNavigate();
  const {pathname,hash} = useLocation();
  const navigate = (to:string) => route(to, {state:{headerOrigin:'cabinet'}});
  const inCabinet = pathname==='/cabinet';
  const coursesActive = inCabinet && hash==='#courses';
  const ratingActive = inCabinet && hash==='#leaderboard';
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const mobileMenuId = useId();
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      setIsMobileMenuOpen(false);
      mobileTrigger.current?.focus();
    };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [isMobileMenuOpen]);
  const [isLibraryMenuOpen, setIsLibraryMenuOpen] = useState(false);
  const [isAdminMenuOpen, setIsAdminMenuOpen] = useState(false);
  const userId=user?.id;
  const handleExitToMain=()=>route('/');
  const showSection=(courses:boolean)=>{
    setIsMobileMenuOpen(false);
    if (!inCabinet || ratingActive || courses !== coursesActive) navigate(courses ? '/cabinet#courses' : '/cabinet');
    else if (courses) document.getElementById('courses')?.scrollIntoView();
    else window.scrollTo({top:0,behavior:'instant'});
  };
  const [ownAvatar, setOwnAvatar] = useState({ id: '', url: '' });
  useEffect(()=>{
    if (!media || !userId) return;
    let live=true;
    let current='';
    let revision=0;
    const load=async()=>{
      const version=++revision;
      const url=await fetchPersonalMedia(userId,'avatar').catch(()=>'');
      if (!live || version!==revision) { if(url) URL.revokeObjectURL(url); return; }
      if (current) URL.revokeObjectURL(current);
      current=url;
      setOwnAvatar({id:userId,url});
    };
    void load();
    window.addEventListener('edu-avatar-changed',load);
    return ()=>{live=false; window.removeEventListener('edu-avatar-changed',load); if(current) URL.revokeObjectURL(current);};
  },[userId]);
  const cabinetAvatar = (ownAvatar.id===userId ? ownAvatar.url : '') || profile?.avatar_url;
  // Закрытие выпадающих меню при клике вне их
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('.library-menu') && !target.closest('.admin-menu')) {
        setIsLibraryMenuOpen(false);
        setIsAdminMenuOpen(false);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  const handleGoToProfile = () => {
    window.scrollTo({top:0,behavior:"instant"});
    navigate("/profile");
  };

  const handleNavigateToAR = () => {
    navigate("/ar-module");
  };

  const handleNavigateToVR = () => {
    navigate("/vr-module");
  };

  const handleNavigateToSim = () => {
    navigate("/simulators");
  };

  const handleNavigateToMap = () => {
    navigate("/map");
  };

  const handleNavigateToGlossary = () => {
    navigate("/glossary");
  };

  const handleNavigateToArticles = () => {
    navigate("/articles");
  };

  const handleNavigateToBooks = () => {
    navigate("/books");
  };

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) { alert('Не удалось завершить сеанс. Повторите попытку.'); return; }
    route("/");
  };

  const displayName = profile
    ? `${profile.first_name || ""} ${profile.last_name || ""}`.trim() ||
      (user?.email ? user.email.split("@")[0] : "Пользователь")
    : user?.email
      ? user.email.split("@")[0]
      : "Пользователь";

  const getInitials = () => {
    if (profile?.first_name && profile?.last_name) {
      return `${profile.first_name[0]}${profile.last_name[0]}`.toUpperCase();
    }
    if (profile?.first_name) {
      return profile.first_name[0].toUpperCase();
    }
    if (profile?.last_name) {
      return profile.last_name[0].toUpperCase();
    }
    return String(displayName?.[0] ?? "U").toUpperCase();
  };

  return (
      <header className="sticky top-0 z-40 cabinet-shared-header" aria-label="Шапка личного кабинета">
        <div className="desk-nav">
          <button className="wordmark" onClick={handleExitToMain}><img src={logo} alt=""/>Югра.нефть</button>
          {user && (
            <div className="flex items-center space-x-2 sm:space-x-4">
              {/* Десктопная навигация */}
              <nav className="hidden xl:flex items-center">
                <button className="" aria-current={inCabinet && !coursesActive && !ratingActive ? 'page' : undefined} onClick={()=>showSection(false)}>Обзор</button>
                <button aria-current={pathname.startsWith('/projects') ? 'page' : undefined} onClick={()=>navigate('/projects')}>Проекты</button>
                <button aria-current={pathname.startsWith('/events') ? 'page' : undefined} onClick={()=>navigate('/events')}>Афиша</button>
                <button
                  aria-current={coursesActive ? 'page' : undefined} onClick={()=>showSection(true)}
                  className={`px-4 py-2 rounded-lg font-medium transition-all duration-200 ${coursesActive
                    ? "bg-yellow-500 text-black shadow-lg shadow-yellow-500/50"
                    : "text-yellow-400 hover:bg-yellow-500 hover:text-black"
                  }`}
                >
                  <BookOpen className="w-4 h-4 inline mr-1" />
                  Курсы
                </button>
                <button
                  aria-current={pathname==='/ar-module' ? 'page' : undefined} onClick={handleNavigateToAR}
                  className="px-4 py-2 rounded-lg font-medium transition-all duration-200 text-yellow-400 hover:bg-yellow-500 hover:text-black"
                >
                  <Compass className="w-4 h-4 inline mr-1" />
                  AR
                </button>
                <button
                  aria-current={pathname==='/vr-module' ? 'page' : undefined} onClick={handleNavigateToVR}
                  className="px-4 py-2 rounded-lg font-medium transition-all duration-200 text-yellow-400 hover:bg-yellow-500 hover:text-black"
                >
                  <Compass className="w-4 h-4 inline mr-1" />
                  VR
                </button>
                <button
                  aria-current={pathname==='/simulators' ? 'page' : undefined} onClick={handleNavigateToSim}
                  className="px-4 py-2 rounded-lg font-medium transition-all duration-200 text-yellow-400 hover:bg-yellow-500 hover:text-black"
                >
                  <Compass className="w-4 h-4 inline mr-1" />
                  Симуляторы
                </button>
                <button
                  aria-current={pathname==='/map' ? 'page' : undefined} onClick={handleNavigateToMap}
                  className="px-4 py-2 rounded-lg font-medium transition-all duration-200 text-yellow-400 hover:bg-yellow-500 hover:text-black"
                >
                  <Map className="w-4 h-4 inline mr-1" />
                  Карта
                </button>

                {/* Библиотека */}
                <div className="relative library-menu">
                  <button
                    onClick={() => setIsLibraryMenuOpen(!isLibraryMenuOpen)}
                    className="flex items-center gap-1 px-4 py-2 rounded-lg font-medium transition-all duration-200 text-yellow-400 hover:bg-yellow-500 hover:text-black"
                  >
                    <Library className="w-4 h-4 mr-1" />
                    Библиотека
                    <ChevronRight className={`w-4 h-4 transition-transform ${isLibraryMenuOpen ? 'rotate-90' : ''}`} />
                  </button>

                  {isLibraryMenuOpen && (
                    <div className="absolute top-full right-0 mt-2 w-56 bg-gray-800 rounded-lg shadow-xl border border-gray-700 overflow-hidden z-50">
                      <button
                        onClick={() => { handleNavigateToGlossary(); setIsLibraryMenuOpen(false); }}
                        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-700 transition text-sm text-white"
                      >
                        <BookOpen className="w-4 h-4 text-yellow-400" />
                        <span>Словарь терминов</span>
                      </button>
                      <button
                        onClick={() => { handleNavigateToArticles(); setIsLibraryMenuOpen(false); }}
                        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-700 transition text-sm text-white"
                      >
                        <FileText className="w-4 h-4 text-yellow-400" />
                        <span>Технические статьи</span>
                      </button>
                      <button
                        onClick={() => { handleNavigateToBooks(); setIsLibraryMenuOpen(false); }}
                        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-700 transition text-sm text-white"
                      >
                        <Book className="w-4 h-4 text-yellow-400" />
                        <span>Книги и методички</span>
                      </button>
                    </div>
                  )}
                </div>
              </nav>

              {/* Профиль и админ-меню */}
              <div className="flex items-center space-x-2 sm:space-x-3">
                <div
                  className="flex items-center gap-2 cursor-pointer group bg-gray-900/50 rounded-full pl-2 pr-3 py-1 hover:bg-gray-800 transition-all duration-300"
                  onClick={handleGoToProfile}
                  title="Перейти в профиль" role="button" tabIndex={0} aria-label="Перейти в профиль"
                  onKeyDown={e=>{if(e.key==="Enter" || e.key===" "){e.preventDefault();handleGoToProfile();}}}
                >
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-yellow-400 to-yellow-600 overflow-hidden flex items-center justify-center border-2 border-yellow-400 shadow-lg group-hover:shadow-yellow-400/50 transition-all duration-300">
                    {cabinetAvatar ? (
                      <img src={cabinetAvatar} alt="Аватар" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-black font-bold text-lg">{getInitials()}</span>
                    )}
                  </div>
                  <div className="hidden sm:block">
                    <span className="text-yellow-400 font-medium group-hover:text-yellow-300 transition-colors">
                      {displayName}
                    </span>
                    {profile?.class_num && (
                      <span className="text-gray-300 text-xs block">{profile.class_num} класс</span>
                    )}
                  </div>
                </div>

                {/* Админское меню */}
                {isAdmin && (
                  <div className="hidden xl:block relative admin-menu">
                    <button
                      onClick={() => setIsAdminMenuOpen(!isAdminMenuOpen)}
                      className="flex items-center gap-1 border border-yellow-500/30 hover:bg-yellow-500 hover:text-black text-yellow-400 font-medium py-2 px-4 rounded-lg transition-all duration-200"
                    >
                      <Settings className="w-4 h-4" />
                      <span>Управление</span>
                      <ChevronRight className={`w-4 h-4 transition-transform ${isAdminMenuOpen ? 'rotate-90' : ''}`} />
                    </button>

                    {isAdminMenuOpen && (
                      <div className="absolute right-0 mt-2 w-48 bg-gray-800 rounded-lg shadow-xl border border-gray-700 overflow-hidden z-50">
                        <button
                          onClick={() => { navigate('/admin/users'); setIsAdminMenuOpen(false); }}
                          className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-700 transition text-sm text-white"
                        >
                          <Settings className="w-4 h-4 text-yellow-400" />
                          <span>Пользователи</span>
                        </button><button
                          onClick={() => { navigate('/admin/events'); setIsAdminMenuOpen(false); }}
                          className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-700 transition text-sm text-white"
                        >
                          <Calendar className="w-4 h-4 text-yellow-400" />
                          <span>Мероприятия</span>
                        </button>
                        <button
                          onClick={() => { navigate('/admin/courses'); setIsAdminMenuOpen(false); }}
                          className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-700 transition text-sm text-white"
                        >
                          <BookOpen className="w-4 h-4 text-yellow-400" />
                          <span>Курсы</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <button
                  onClick={handleLogout}
                  className="hidden sm:inline-flex items-center space-x-1 border border-red-500/30 hover:bg-red-500 hover:text-white text-red-400 font-medium py-2 px-4 rounded-lg transition-all duration-200"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Выйти</span>
                </button>

                <button
                  className="xl:hidden p-2 rounded-lg hover:bg-white/10 transition-colors"
                  onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                  aria-label="Меню кабинета" aria-expanded={isMobileMenuOpen} aria-controls={mobileMenuId} ref={mobileTrigger}
                >
                  {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Мобильное меню */}
        {user && (
          <div id={mobileMenuId} hidden={!isMobileMenuOpen} className="xl:hidden bg-black border-t border-gray-800 px-4 py-3 animate-slideDown">
            <nav className="flex flex-col space-y-2">
              <button className="p-3 text-left aria-[current=page]:text-amber-400" aria-current={inCabinet && !coursesActive && !ratingActive ? 'page' : undefined} onClick={()=>showSection(false)}>Обзор</button>
              <button className="p-3 text-left" aria-current={pathname.startsWith('/projects') ? 'page' : undefined} onClick={()=>navigate('/projects')}>Проекты</button>
              <button className="p-3 text-left" aria-current={pathname.startsWith('/events') ? 'page' : undefined} onClick={()=>navigate('/events')}>Афиша</button>
              <button
                aria-current={coursesActive ? 'page' : undefined} onClick={()=>showSection(true)}
                className={`px-4 py-3 rounded-lg font-medium text-left transition flex items-center ${coursesActive
                  ? "bg-yellow-500 text-black"
                  : "text-yellow-400 hover:bg-yellow-500 hover:text-black"
                }`}
              >
                <BookOpen className="w-5 h-5 mr-3" />
                Курсы
              </button>
              <button
                onClick={() => { navigate("/profile"); setIsMobileMenuOpen(false); }}
                className="px-4 py-3 flex items-center text-yellow-400"
              >
                <User className="w-5 h-5 mr-3" />
                Профиль
              </button>
              <button
                onClick={() => { handleNavigateToAR(); setIsMobileMenuOpen(false); }}
                className="px-4 py-3 rounded-lg font-medium text-left transition flex items-center text-yellow-400 hover:bg-yellow-500 hover:text-black"
              >
                <Compass className="w-5 h-5 mr-3" />
                AR-модуль
              </button>
              <button
                onClick={() => { handleNavigateToVR(); setIsMobileMenuOpen(false); }}
                className="px-4 py-3 rounded-lg font-medium text-left transition flex items-center text-yellow-400 hover:bg-yellow-500 hover:text-black"
              >
                <Compass className="w-5 h-5 mr-3" />
                VR-модуль
              </button>
              <button
                onClick={() => { handleNavigateToSim(); setIsMobileMenuOpen(false); }}
                className="px-4 py-3 rounded-lg font-medium text-left transition flex items-center text-yellow-400 hover:bg-yellow-500 hover:text-black"
              >
                <Compass className="w-5 h-5 mr-3" />
                Симуляторы
              </button>
              <button
                onClick={() => { handleNavigateToMap(); setIsMobileMenuOpen(false); }}
                className="px-4 py-3 rounded-lg font-medium text-left transition flex items-center text-yellow-400 hover:bg-yellow-500 hover:text-black"
              >
                <Map className="w-5 h-5 mr-3" />
                Карта месторождений
              </button>

              {/* Библиотека в мобильном меню */}
              <div className="border-t border-gray-800 pt-2 mt-2">
                <div className="px-4 py-2 text-yellow-400 font-bold flex items-center">
                  <Library className="w-5 h-5 mr-3" />
                  Библиотека
                </div>
                <button
                  onClick={() => { handleNavigateToGlossary(); setIsMobileMenuOpen(false); }}
                  className="w-full px-8 py-3 rounded-lg font-medium text-left transition flex items-center text-yellow-400 hover:bg-yellow-500 hover:text-black"
                >
                  <BookOpen className="w-4 h-4 mr-3" />
                  Словарь терминов
                </button>
                <button
                  onClick={() => { handleNavigateToArticles(); setIsMobileMenuOpen(false); }}
                  className="w-full px-8 py-3 rounded-lg font-medium text-left transition flex items-center text-yellow-400 hover:bg-yellow-500 hover:text-black"
                >
                  <FileText className="w-4 h-4 mr-3" />
                  Технические статьи
                </button>
                <button
                  onClick={() => { handleNavigateToBooks(); setIsMobileMenuOpen(false); }}
                  className="w-full px-8 py-3 rounded-lg font-medium text-left transition flex items-center text-yellow-400 hover:bg-yellow-500 hover:text-black"
                >
                  <Book className="w-4 h-4 mr-3" />
                  Книги и методички
                </button>

                {/* Админские пункты в мобильной версии */}
                {isAdmin && (
                  <>
                    <div className="border-t border-gray-800 pt-2 mt-2">
                      <div className="px-4 py-2 text-yellow-400 font-bold flex items-center">
                        <Settings className="w-5 h-5 mr-3" />
                        Управление
                      </div>
                      <button
                        onClick={() => { navigate('/admin/users'); setIsMobileMenuOpen(false); }}
                        className="w-full px-8 py-3 rounded-lg font-medium text-left transition flex items-center text-yellow-400 hover:bg-yellow-500 hover:text-black"
                      >
                        <Settings className="w-4 h-4 mr-3" />
                        Пользователи
                      </button><button
                        onClick={() => { navigate('/admin/events'); setIsMobileMenuOpen(false); }}
                        className="w-full px-8 py-3 rounded-lg font-medium text-left transition flex items-center text-yellow-400 hover:bg-yellow-500 hover:text-black"
                      >
                        <Calendar className="w-4 h-4 mr-3" />
                        Мероприятия
                      </button>
                      <button
                        onClick={() => { navigate('/admin/courses'); setIsMobileMenuOpen(false); }}
                        className="w-full px-8 py-3 rounded-lg font-medium text-left transition flex items-center text-yellow-400 hover:bg-yellow-500 hover:text-black"
                      >
                        <BookOpen className="w-4 h-4 mr-3" />
                        Курсы
                      </button>
                    </div>
                  </>
                )}
              </div>

              <div className="border-t border-gray-800 pt-2 mt-2">
                <button
                  onClick={() => { handleExitToMain(); setIsMobileMenuOpen(false); }}
                  className="w-full px-4 py-3 rounded-lg font-medium text-left transition flex items-center text-yellow-400 hover:bg-yellow-500 hover:text-black"
                >
                  На главную
                </button>
                <button
                  onClick={() => { handleLogout(); setIsMobileMenuOpen(false); }}
                  className="w-full px-4 py-3 rounded-lg font-medium text-left transition flex items-center text-red-400 hover:bg-red-500 hover:text-white"
                >
                  <LogOut className="w-5 h-5 mr-3" />
                  Выйти
                </button>
              </div>
            </nav>
          </div>
        )}
      </header>
  );
}
