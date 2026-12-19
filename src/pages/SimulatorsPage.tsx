import SectionIntro from '../components/SectionIntro';
import './practice-catalog.css';
import React, { useState } from 'react';
import {
  Cpu, Target, Info,
  Filter, ArrowDown, Eye,
  Mountain, Waves, Flag, Drill as DrillIcon,
  Zap,
  MousePointer, RefreshCw, HelpCircle
} from 'lucide-react';

// ==================== КОМПОНЕНТ КАРТОЧКИ СИМУЛЯТОРА ====================
interface SimulatorCardProps {
  title: string;
  description: string;
  simpleExplanation: string;  // простое объяснение без пометки "для школьников"
  icon: string;
  iconBgColor: string;
  badgeText: string;
  badgeColor: string;
  time: string;
  difficulty: string;
  category: string;

  onClick: () => void;
  isNew?: boolean;
}

const SimulatorCard: React.FC<SimulatorCardProps> = ({
  title, description, simpleExplanation, badgeText, time, difficulty, category, onClick, isNew,
}) => {
  const Symbol = category === 'geology' ? Mountain : category === 'drilling' ? DrillIcon : category === 'hydro' ? Waves : Cpu;
  return <article className="edu-simulator-card">
    <div className="edu-simulator-cover" data-cover={category} aria-hidden="true"><img src={'/images/simulators/'+category+'.webp'} alt="" loading="lazy" width={620} height={410}/><span><Symbol size={16}/><span>Практикум</span></span></div>
    <div className="edu-simulator-content">
      <div className="edu-simulator-meta"><span>{badgeText}</span><span>{difficulty}</span><span>{time}</span>{isNew && <span>Новинка</span>}</div>
      <h3>{title}</h3><p>{description}</p><p className="edu-simulator-example">{simpleExplanation}</p>
      <button type="button" className="edu-simulator-run" onClick={onClick}><Eye size={19} aria-hidden="true" />Запустить тренажёр</button>
    </div>
  </article>;
};

// ==================== ГАЙД ПО ИСПОЛЬЗОВАНИЮ СИМУЛЯТОРОВ ====================
const GuideSection: React.FC = () => {
  return (
    <section className="container mx-auto px-4 py-12">
      <div className="bg-gray-800/30 backdrop-blur-sm rounded-3xl p-8 border border-gray-700">
        <div className="flex items-center gap-3 mb-6">
          <div className="bg-yellow-500/20 p-3 rounded-xl">
            <HelpCircle className="w-8 h-8 text-yellow-400" />
          </div>
          <h2 className="text-3xl font-bold text-white">Как пользоваться симуляторами</h2>
        </div>

        <p className="text-gray-300 mb-8 text-lg">
          Все симуляторы работают прямо в браузере, бесплатно и без установки. Вы можете экспериментировать, менять параметры и наблюдать за результатами — это безопасно и наглядно!
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="bg-gray-700/30 rounded-xl p-5 border border-gray-600">
            <div className="bg-yellow-500/20 w-12 h-12 rounded-xl flex items-center justify-center mb-4">
              <MousePointer className="w-6 h-6 text-yellow-400" />
            </div>
            <h3 className="text-lg font-bold text-white mb-2">1. Выберите симулятор</h3>
            <p className="text-sm text-gray-400">Нажмите на карточку интересующего вас симулятора. Можно использовать фильтры и сортировку, чтобы быстрее найти нужный.</p>
          </div>

          <div className="bg-gray-700/30 rounded-xl p-5 border border-gray-600">
            <div className="bg-yellow-500/20 w-12 h-12 rounded-xl flex items-center justify-center mb-4">
              <Eye className="w-6 h-6 text-yellow-400" />
            </div>
            <h3 className="text-lg font-bold text-white mb-2">2. Запустите</h3>
            <p className="text-sm text-gray-400">Нажмите «Запустить тренажёр». Большинство симуляторов откроются в этой же вкладке, а некоторые — в новой (вы всегда сможете вернуться).</p>
          </div>

          <div className="bg-gray-700/30 rounded-xl p-5 border border-gray-600">
            <div className="bg-yellow-500/20 w-12 h-12 rounded-xl flex items-center justify-center mb-4">
              <Zap className="w-6 h-6 text-yellow-400" />
            </div>
            <h3 className="text-lg font-bold text-white mb-2">3. Экспериментируйте</h3>
            <p className="text-sm text-gray-400">Изменяйте параметры, нажимайте на кнопки, наблюдайте за изменениями на графиках или 3D-моделях. Не бойтесь ошибаться — это учебные симуляторы.</p>
          </div>

          <div className="bg-gray-700/30 rounded-xl p-5 border border-gray-600">
            <div className="bg-yellow-500/20 w-12 h-12 rounded-xl flex items-center justify-center mb-4">
              <RefreshCw className="w-6 h-6 text-yellow-400" />
            </div>
            <h3 className="text-lg font-bold text-white mb-2">4. Вернитесь к выбору</h3>
            <p className="text-sm text-gray-400">Закончив работу, просто закройте вкладку или нажмите кнопку «Назад» в браузере, чтобы выбрать другой симулятор.</p>
          </div>
        </div>

        <div className="mt-6 bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-4 flex items-start gap-3">
          <Info className="w-5 h-5 text-yellow-400 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-gray-300">
            <span className="font-semibold text-yellow-400">Важно:</span> Если симулятор не запускается, проверьте подключение к интернету, разрешите всплывающие окна (для тех, что открываются в новой вкладке) или обновите страницу. Все симуляторы оптимизированы для работы на компьютерах и планшетах.
          </p>
        </div>
      </div>
    </section>
  );
};

// ==================== СИМУЛЯТОРЫ (все наши) ====================
const GrpSimulator: React.FC = () => {
  const openSimulator = () => {
    window.location.href = '/simulators/grp-simulator.html';
  };

  return (
    <SimulatorCard
      title="ГРП Симулятор"
      description="Гидроразрыв пласта — моделирование трещины."
      simpleExplanation="Показывает, как создаются трещины в породе, чтобы нефть легче выходила. Можно менять давление и наблюдать за ростом трещины."
      icon="🏔️"
      iconBgColor="bg-yellow-500"
      badgeText="ГРП"
      badgeColor="bg-yellow-500/20 text-yellow-400"
      time="30 мин"
      difficulty="Средний"
      category="grp"

      onClick={openSimulator}
      isNew={true}
    />
  );
};

const PetrelSimulator: React.FC = () => {
  const openSimulator = () => {
    window.location.href = '/simulators/petrel-lite.html';
  };

  return (
    <SimulatorCard
      title="Petrel Lite"
      description="Геологическое моделирование пластов."
      simpleExplanation="Строит 3D-модель подземных слоёв. Помогает увидеть, где находятся нефть, газ и вода."
      icon="🗻"
      iconBgColor="bg-purple-500"
      badgeText="Геология"
      badgeColor="bg-purple-500/20 text-purple-400"
      time="15 мин"
      difficulty="Начальный"
      category="geology"

      onClick={openSimulator}
    />
  );
};

const EclipseSimulator: React.FC = () => {
  const openSimulator = () => {
    window.location.href = '/simulators/eclipse-lite.html';
  };

  return (
    <SimulatorCard
      title="Eclipse Lite"
      description="Гидродинамическое моделирование."
      simpleExplanation="Моделирует движение нефти и газа в пласте. Показывает, как меняется добыча со временем."
      icon="🌊"
      iconBgColor="bg-blue-500"
      badgeText="Гидродинамика"
      badgeColor="bg-blue-500/20 text-blue-400"
      time="20 мин"
      difficulty="Средний"
      category="hydrodynamic"

      onClick={openSimulator}
    />
  );
};

const TNavigatorSimulator: React.FC = () => {
  const openSimulator = () => {
    window.location.href = '/simulators/tnavigator-lite.html';
  };

  return (
    <SimulatorCard
      title="tNavigator Lite"
      description="Отечественный симулятор месторождений."
      simpleExplanation="Быстрый симулятор, похожий на Eclipse. Показывает, как работают скважины и как изменяются потоки нефти."
      icon="🇷🇺"
      iconBgColor="bg-red-500"
      badgeText="Гидродинамика"
      badgeColor="bg-red-500/20 text-red-400"
      time="25 мин"
      difficulty="Средний"
      category="russian"

      onClick={openSimulator}
    />
  );
};

const DrillingSimulator: React.FC = () => {
  const openSimulator = () => {
    window.location.href = '/simulators/drilling-lite.html';
  };

  return (
    <SimulatorCard
      title="Drilling Office Lite"
      description="Проектирование бурения."
      simpleExplanation="Позволяет спроектировать траекторию скважины. Можно выбрать угол бурения, чтобы точно попасть в нефтяной пласт."
      icon="🛢️"
      iconBgColor="bg-orange-500"
      badgeText="Бурение"
      badgeColor="bg-orange-500/20 text-orange-400"
      time="20 мин"
      difficulty="Средний"
      category="drilling"

      onClick={openSimulator}
    />
  );
};

const FieldDirectorSimulator: React.FC = () => {
  const openSimulator = () => {
    window.open('https://mydriedybistudios.github.io/directorfield/', '_blank');
  };

  return (
    <SimulatorCard
      title="Директор месторождения"
      description="Стратегический симулятор управления."
      simpleExplanation="Игра, где нужно управлять нефтяной компанией: бурить скважины, продавать нефть, конкурировать с другими компаниями."
      icon="🏭"
      iconBgColor="bg-green-500"
      badgeText="Управление"
      badgeColor="bg-green-500/20 text-green-400"
      time="60 мин"
      difficulty="Средний"
      category="management"

      onClick={openSimulator}
    />
  );
};

// ==================== ОСНОВНОЙ КОМПОНЕНТ ====================
const SimulatorsPage: React.FC = () => {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const categories = [
    { id: 'all', name: 'Все симуляторы', icon: Filter },
    { id: 'grp', name: 'ГРП', icon: Target },
    { id: 'geology', name: 'Геология', icon: Mountain },
    { id: 'hydrodynamic', name: 'Гидродинамика', icon: Waves },
    { id: 'russian', name: 'Отечественные', icon: Flag },
    { id: 'drilling', name: 'Бурение', icon: DrillIcon },
    { id: 'management', name: 'Управление', icon: Cpu },
  ];

  const allSimulators = [
    { id: 'petrel', category: 'geology' },
    { id: 'drilling', category: 'drilling' },
    { id: 'eclipse', category: 'hydrodynamic' },
    { id: 'grp', category: 'grp' },
    { id: 'tnavigator', category: 'russian' },
    { id: 'fielddirector', category: 'management' },
  ];
  const filteredSimulators = allSimulators.filter(sim=>selectedCategory==='all'||sim.category===selectedCategory);

  const renderSimulator = (id: string) => {
    switch (id) {
      case 'grp': return <GrpSimulator />;
      case 'petrel': return <PetrelSimulator />;
      case 'eclipse': return <EclipseSimulator />;
      case 'tnavigator': return <TNavigatorSimulator />;
      case 'drilling': return <DrillingSimulator />;
      case 'fielddirector': return <FieldDirectorSimulator />;
      default: return null;
    }
  };

  return (
    <main className="edu-interior edu-sim-page min-h-screen bg-gradient-to-b from-gray-900 via-gray-800 to-black text-white">
      <SectionIntro label="Инженерная практика" title={<>Инженерные <span>симуляторы</span></>} description="Изучите пласт, спроектируйте скважину или разберите работу месторождения. Здесь можно попробовать себя в роли инженера." photo="/images/simulators/geology.webp">
        <a href="#sim-list">Выбрать тренажёр <ArrowDown size={19}/></a>
        <a href="#sim-guide">Как пользоваться</a>
      </SectionIntro>
      <section id="sim-list" className="sim-library" aria-labelledby="sim-catalog-title">
        <div className="sim-library-title"><div className="sim-catalog-copy"><p>Инженерная практика</p><h2 id="sim-catalog-title">Тренажёры</h2></div></div>
        <div className="sim-category-index" role="group" aria-label="Фильтр по направлениям">
          {categories.map(({id,name,icon:Icon})=><button type="button" key={id} aria-pressed={selectedCategory===id} onClick={()=>setSelectedCategory(id)}><Icon size={17} aria-hidden="true"/><span>{name}</span></button>)}
        </div>
        <div className="sim-results" aria-live="polite">
          {filteredSimulators.map(sim=><div key={sim.id}>{renderSimulator(sim.id)}</div>)}
          {!filteredSimulators.length && <p>В этой категории тренажёров пока нет.</p>}
        </div>
      </section>
      <div id="sim-guide"><GuideSection /></div>
    </main>
  );
};

export default SimulatorsPage;


