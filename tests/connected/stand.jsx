import Cabinet from '../../src/pages/Cabinet';
import Reviews, { ReviewList } from '../../src/pages/ReviewsPage';
import Catalog from '../../src/pages/CourseCatalog';
import BooksPage from '../../src/pages/BooksPage';
import MapPage from '../../src/pages/MapPage';
import GlossaryPage from '../../src/pages/GlossaryPage';
import ArticlesPage from '../../src/pages/ArticlesPage';
import {EventsPage as PublicEvents} from '../../src/pages/EventsPage';
import ProjectDetail from '../../src/pages/ProjectDetail';
import Directory from '../../src/pages/Directory';
import CareerTestPage from '../../src/pages/CareerTestPage';
import ParticipantProfile from '../../src/pages/ParticipantProfile';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Outlet } from 'react-router-dom';
import Hub from '../../src/pages/Hub';
import Profile from '../../src/pages/Profile';
import Administration, { Accounts, Reports, AuditLog } from '../../src/pages/Administration';
import { AdminProfilePage, MentorReviewQueue } from '../../src/components/AdminMentorProfiles';
import AdminDefenseReview from '../../src/components/AdminDefenseReview';
import Courses from '../../src/pages/AdminCoursesPage';
import Events from '../../src/pages/AdminEventsPage';
import Invite from '../../src/components/InviteMember';
import Header from '../../src/components/Header';
import CabinetHeader from '../../src/components/CabinetHeader';
import { NavigationOriginTracker, SectionLayout } from '../../src/components/NavigationOrigin';
const no = () => {};
const navFixture = <><NavigationOriginTracker/><Routes>
  <Route path="/" element={<div className="academy"><Header interior onLogin={no} onRegister={no}/></div>} />
  <Route path="/cabinet" element={<div className="desk"><CabinetHeader user={{id:window.subject,email:'qa@example.invalid'}} profile={{first_name:'QA'}} isAdmin={false}/></div>} />
  <Route element={<SectionLayout onLogin={no} onRegister={no}/>}>
    <Route path="/events" element={<h1>Раздел афиши</h1>}/>
    <Route path="/map" element={<h1>Раздел карты</h1>}/>
  </Route>
</Routes></>;
createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    {process.env.QA_HEADER_ONLY === '1' ? navFixture : <Routes>
      <Route element={<Outlet context={window.subject} />}>
        <Route path="/projects/:id" element={<ProjectDetail />} />
        <Route path="/reviews" element={<Reviews />} />
        <Route path="/cabinet" element={<Cabinet onLogin={no} onRegister={no}/>} />
        <Route path="/courses" element={<Catalog />} />
        <Route path="/books" element={<BooksPage />} />
        <Route element={<SectionLayout onLogin={no} onRegister={no}/>}> <Route path="/map" element={<MapPage />} /> </Route>
        <Route path="/glossary" element={<GlossaryPage />} />
        <Route path="/articles" element={<ArticlesPage />} />
        <Route path="/career-test" element={<CareerTestPage />} />
        <Route path="/events" element={<PublicEvents onLogin={()=>{}} />} />
        <Route path="/people"  element={<Directory />} />
        <Route path="/people/:handle" element={<ParticipantProfile />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/admin" element={<Administration />}>
          <Route path="reports" element={<Reports />} />
          <Route path="audit" element={<AuditLog />} />
          <Route path="reviews" element={<ReviewList moderating all />} />
          <Route path="users" element={<Accounts />} />
          <Route path="users/:id" element={<AdminProfilePage />} />
          <Route path="mentor-requests" element={<MentorReviewQueue />} />
          <Route path="defenses" element={<AdminDefenseReview />} />
          <Route path="courses" element={<Courses />} />
          <Route path="events" element={<Events />} />
        </Route>
        <Route path="/team" element={<Invite projectId={window.project} />} />
        <Route path="*" element={<Hub />} />
      </Route>
    </Routes>}
  </BrowserRouter>,
);

