import {TeacherOffice} from './pages/ContestOffice';
import Administration, { Accounts, Reports, AuditLog } from './pages/Administration';
import { AdminProfilePage, MentorReviewQueue } from './components/AdminMentorProfiles';
import AdminDefenseReview from './components/AdminDefenseReview';
import { useState, lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Link } from 'react-router-dom';
import AuthModals from './components/AuthModals';
import ParticipantProfile from './pages/ParticipantProfile';
import { ReviewList } from './pages/ReviewsPage';
const Profile = lazy(() => import('./pages/Profile'));
const Cabinet = lazy(() => import('./pages/Cabinet'));
import ArticleDesk from './components/ArticleDesk';
import RecoverAccount from './pages/RecoverAccount';
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'));
const TermsOfService = lazy(() => import('./pages/TermsOfService'));
import MainPage from './pages/MainPage';
import { NavigationOriginTracker, SectionLayout } from './components/NavigationOrigin';
import RouteScroll from './components/RouteScroll';
import ReviewsPage from './pages/ReviewsPage';
const ARModule = lazy(() => import('./pages/ARModule'));
const VRModule = lazy(() => import('./pages/VRModule'));
const UniversitiesPage = lazy(() => import('./pages/UniversitiesPage'));
const CareerTestPage = lazy(() => import('./pages/CareerTestPage'));
const SimulatorsPage = lazy(() => import('./pages/SimulatorsPage'));
const MapPage = lazy(() => import('./pages/MapPage'));
const GlossaryPage = lazy(() => import('./pages/GlossaryPage'));
const ArticlesPage = lazy(() => import('./pages/ArticlesPage'));
const BooksPage = lazy(() => import('./pages/BooksPage'));
const EventsPage = lazy(() =>
  import('./pages/EventsPage').then((module) => ({ default: module.EventsPage })),
);
const EventDetailPage = lazy(() =>
  import('./pages/EventDetailPage').then((module) => ({ default: module.EventDetailPage })),
);
const AdminEventsPage = lazy(() => import('./pages/AdminEventsPage'));
const AdminCoursesPage = lazy(() => import('./pages/AdminCoursesPage'));
import ProjectAccess from './components/ProjectAccess';
import RoleCabinet from './components/RoleCabinet';
const ProjectsPage = lazy(() => import('./pages/ProjectsPage'));
const TeacherProjectChat = lazy(() => import('./components/TeacherProjectChats').then(m=>({default:m.TeacherProjectChat}))); 
const ProjectDetail = lazy(() => import('./pages/ProjectDetail'));
const ProjectCreate = lazy(() => import('./pages/ProjectCreate'));

const Directory = lazy(() => import('./pages/Directory'));
const Hub = lazy(() => import('./pages/Hub'));
const CourseCatalog = lazy(() => import('./pages/CourseCatalog'));
const Competitions = lazy(() => import('./pages/Competitions'));
const JuryApplicationPage = lazy(() => import('./pages/Competitions').then(m=>({default:m.JuryApplicationPage}))); 
function App() {
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const handleLogin = () => setIsLoginModalOpen(true);
  const handleRegister = () => setIsRegisterModalOpen(true);

  const handleAuthSuccess = () => {
    setIsLoginModalOpen(false);
    setIsRegisterModalOpen(false);
  };

  return (
    <Router>
      <NavigationOriginTracker />
      <RouteScroll />
      <div className="App">
        <Suspense
          fallback={
            <main role="status" className="p-12 text-center">
              Открываем раздел…
            </main>
          }
        >
          <Routes>
            <Route path="/" element={<MainPage onLogin={handleLogin} onRegister={handleRegister} />} />
            <Route path="/cabinet" element={<Cabinet onLogin={handleLogin} onRegister={handleRegister}/>} />
            <Route element={<SectionLayout onLogin={handleLogin} onRegister={handleRegister}/>}>
            <Route path="/courses" element={<CourseCatalog onLogin={handleLogin} />} />
            <Route path="/competitions-preview" element={<Navigate replace to="/competitions" />} />
            <Route element={<ProjectAccess onLogin={handleLogin} />}>
              <Route path="/competitions" element={<Competitions key="learner" />} />
              <Route path="/competition-teacher" element={<RoleCabinet required="teacher"><TeacherOffice /></RoleCabinet>} />
              <Route path="/jury-application" element={<JuryApplicationPage />} />
              <Route path="/competition-jury" element={<RoleCabinet required="jury"><Competitions key="jury" mode="jury" /></RoleCabinet>} />
              <Route path="/chats" element={<Hub key="chats" />} />
              <Route path="/project-conversation/:projectId" element={<TeacherProjectChat/>}/>
              <Route path="/mentors" element={<Hub key="mentors" />} />
              <Route path="/notifications" element={<Hub key="notifications" />} />
              <Route path="/people" element={<Directory />} />
              <Route path="/people/:handle" element={<ParticipantProfile />} />
              <Route path="/profile" element={<Profile />} />
            </Route>
            <Route path="/recover" element={<RecoverAccount />} />
            <Route path="/reviews" element={<ReviewsPage />} />
            <Route path="/ar-module" element={<ARModule />} />
            <Route path="/vr-module" element={<VRModule />} />
            <Route path="/privacy-policy" element={<PrivacyPolicy />} />
            <Route path="/terms-of-service" element={<TermsOfService />} />
            <Route path="/universities" element={<UniversitiesPage />} />
            <Route path="/career-test" element={<CareerTestPage />} />
            <Route path="/simulators" element={<SimulatorsPage />} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/glossary" element={<GlossaryPage />} />
            <Route path="/events" element={<EventsPage onLogin={handleLogin} />} />
            <Route path="/articles" element={<ArticlesPage />} />
            <Route path="/books" element={<BooksPage />} />
            <Route path="/events/:id" element={<EventDetailPage onLogin={handleLogin} />} />
            <Route element={<ProjectAccess onLogin={handleLogin} />}>
              <Route path="/admin" element={<Administration />}>
                <Route index element={<Navigate to="users" replace />} />
                <Route path="reports" element={<Reports />} />
                <Route path="audit" element={<AuditLog />} />
                <Route path="reviews" element={<ReviewList moderating all />} />
                <Route path="articles" element={<ArticleDesk moderation/>} />
                <Route path="users" element={<Accounts />} />
                <Route path="users/:id" element={<AdminProfilePage />} />
                <Route path="mentor-requests" element={<MentorReviewQueue />} />
                <Route path="defenses" element={<AdminDefenseReview />} />
                <Route path="competitions" element={<Competitions key="admin" mode="admin" />} />
                <Route path="courses" element={<AdminCoursesPage />} />
                <Route path="events" element={<AdminEventsPage />} />
              </Route>
            </Route>
            <Route path="/projects" element={<ProjectAccess onLogin={handleLogin} />}>
              <Route index element={<ProjectsPage />} />
              <Route path="create" element={<ProjectCreate />} />
              <Route path=":id" element={<ProjectDetail />} />
            </Route>
            <Route path="/projects/new" element={<Navigate replace to="/projects/create" />} />
            </Route>
            <Route path="*" element={<main className="academy min-h-[72vh] text-white px-6 py-20" aria-labelledby="missing-page-title">
              <div className="mx-auto max-w-4xl">
              <p className="kicker">Ошибка 404</p>
              <h1 id="missing-page-title" className="mt-4 text-4xl font-bold">Страница не найдена</h1>
              <p className="mt-4">Возможно, адрес изменился или в ссылке есть опечатка.</p>
              <div className="field-actions">
                <Link to="/" state={{headerOrigin:'home'}}>На главную</Link>
                <Link to="/courses">К списку курсов</Link>
              </div>
              </div>
            </main>} />
          </Routes>
        </Suspense>

        {/* Модальные окна */}
        <AuthModals
          isLoginOpen={isLoginModalOpen}
          isRegisterOpen={isRegisterModalOpen}
          onCloseLogin={() => setIsLoginModalOpen(false)}
          onCloseRegister={() => setIsRegisterModalOpen(false)}
          onSwitchToLogin={() => {
            setIsRegisterModalOpen(false);
            setIsLoginModalOpen(true);
          }}
          onSwitchToRegister={() => {
            setIsLoginModalOpen(false);
            setIsRegisterModalOpen(true);
          }}
          onAuthSuccess={handleAuthSuccess}
        />
      </div>
    </Router>
  );
}

export default App;


