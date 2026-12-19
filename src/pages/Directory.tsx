import CommunicationNav from '../components/CommunicationNav';
import PeopleDirectory from '../lib/PeopleDirectory';
import { ShieldCheck } from 'lucide-react';
import './project-directory.css';

export default function Directory() {
  return <main className="edu-community-directory">
    <CommunicationNav/>
    <div className="edu-community-directory__content">
      <PeopleDirectory/>
      <aside className="edu-community-directory__guide" aria-label="Как найти человека">
        <ShieldCheck size={21} aria-hidden="true"/>
        <h2>Как найти человека</h2>
        <p>Если знаете точный @username, начните с него. Можно также искать по имени, если участник разрешил такой поиск.</p>
        <p>Карточка показывает только сведения, которыми участник делится. Доступные действия зависят от его настроек.</p>
      </aside>
    </div>
  </main>;
}