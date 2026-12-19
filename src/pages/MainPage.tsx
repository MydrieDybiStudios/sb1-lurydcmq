
import React from "react";
import Header from "../components/Header";
import HeroSection from "../components/HeroSection";
import CtaSection from "../components/CtaSection";
import Footer from "../components/Footer";
import LearningDirections from "../components/LearningDirections";
import {Link} from "react-router-dom";
// Импорты логотипов
import school1Logo from "../logos/school1-logo.png";
import educationDepartmentLogo from "../logos/education-department-logo.png";
import rnYuganskLogo from "../logos/rn-yugansk-logo.png";
import varwinLogo from "../logos/varwin-logo.png";

  const partners = [
    {
      name: "МОБУ СОШ №1",
      type: "Образовательный партнёр",
      description: "Ведущая общеобразовательная школа Нефтеюганского района",
      logo: school1Logo,
    },
    {
      name: "Департамент Образования",
      type: "Организационный партнёр",
      description: "Координатор образовательных инициатив и программ в районе",
      logo: educationDepartmentLogo,
    },
    {
      name: "РН-Юганскнефтегаз",
      type: "Информационный партнёр",
      description: "Ведущее нефтегазодобывающее предприятие региона",
      logo: rnYuganskLogo,
    },
    {
      name: "Varwin",
      type: "Технический партнёр",
      description: "Платформа для создания VR-решений без программирования",
      logo: varwinLogo,
    }
  ];

function PartnersSection() {
  return <section id="partners" className="editorial">
    <h2>Партнёры</h2>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 my-10">
      {partners.map(({name,logo,type})=><div key={name}>
        <img loading="lazy" src={logo} alt="" className="h-16 w-32 object-contain object-left mb-4"/>
        <h3 className="font-bold">{name}</h3>
        <p className="text-sm mt-1 text-slate-600">{type}</p>
      </div>)}
    </div>
    <a className="edu-partner-cta" href="https://forms.yandex.ru/u/68efb425e010db1cab0dd08b" target="_blank" rel="noopener noreferrer">Стать партнёром</a>
  </section>;
}

function AboutProjectSection() {
  return <section id="about" className="editorial" tabIndex={-1}>
    <p className="kicker">О платформе</p>
    <h2>От геологии до цифровых моделей</h2>
    <p className="max-w-3xl text-lg leading-relaxed">В Югра.нефть можно изучить строение нефтяного пласта, разобраться в методах добычи и попробовать себя в роли инженера. В основе проекта лежит экспозиция Музея нефти имени Р. И. Кузоваткина в Пойковском.</p>
    <p className="max-w-3xl mt-4 text-lg">Проект представили учащиеся Роснефть-класса школы № 1 в Пойковском. В цифровой среде материалы об отрасли дополняют учебные симуляторы, задания и командные проекты.</p><div id="how-it-works" className="grid md:grid-cols-3 gap-8 my-12">
      {[
        ['Выберите направление','Посмотрите, что изучают на платформе. Полные курсы доступны после входа в кабинет.','/courses'],
        ['Проверьте знания','Войдите в кабинет, изучите материалы и пройдите итоговый тест.','#cta'],
        ['Перейдите к практике','Разберите производственную задачу на цифровой модели.','/simulators'],
      ].map(([title,text,url],i)=><a key={url} href={url} className="border-t border-gray-300 pt-5">
        <span className="text-amber-700 font-bold">0{i+1}</span>
        <h3 className="font-bold text-xl my-2">{title}</h3><p>{text}</p>
      </a>)}
    </div>
    <section className="edu-project-story" aria-labelledby="project-purpose">
      <p className="kicker">От исследовательской работы к платформе</p>
      <h3 id="project-purpose">Зачем мы сделали «Югра.нефть»</h3>
      <p>Мы хотели показать, как школьная физика, химия и география связаны с работой нефтегазовой отрасли Югры. Отправной точкой стала экспозиция Музея нефти имени Р. И. Кузоваткина. Исследовательская работа объединила три направления: обучение, экологию и производственные технологии.</p>
      <div className="edu-project-pillars">
        <article><h4>Образование</h4><p>Уроки, тесты, инженерные тренажёры и командные проекты: от устройства пласта до обсуждения своих решений.</p></article>
        <article><h4>Экология</h4><p>«Зелёная Югра» переносит внимание на последствия производства: рекультивацию, экологический мониторинг и углеродный след.</p></article>
        <article><h4>Производство</h4><p>«Югра.нефть PRO» исследует производственные сценарии, включая инженерный прототип умной каски. Это не внедрённая система безопасности.</p></article>
      </div>
      <div className="edu-team-story"><small>Школа № 1 · Пойковский</small><h4>Кто мы и как начали</h4>
        <p>Проект создали Кирилл Пестриков и Антон Морозов, ученики 11-го Роснефть-класса школы № 1 в Пойковском. Научный руководитель — Александр Рахманов. Начали с вопроса: как познакомить школьника с инженерной работой ещё до выбора профессии?</p>
        <p>Связали материалы музея нефти с уроками и цифровыми тренажёрами, а затем развили два соседних направления: экологическую практику и производственный прототип. Так школьник может не просто прочитать о добыче, а разобрать задачу, обсудить выводы и увидеть её экологический контекст.</p>
      </div>
      <details className="edu-project-details"><summary>Как устроена учебная практика</summary>
        <p>Сначала ученик знакомится с процессом на уроке, затем пробует изменить входные параметры в учебной модели и объясняет результат. Тренажёры охватывают моделирование пласта, движение флюидов, бурение и гидроразрыв. VR знакомит с производственными объектами, а AR связывает экспонаты школьного музея нефти с цифровыми моделями и пояснениями.</p>
        <p>Экологическое направление показывает, зачем после освоения участка восстанавливают землю и как оценивают воздействие на окружающую среду. Производственное направление исследует, как данные с устройств могут помогать диспетчеру; прототип не заменяет допущенные к эксплуатации средства безопасности.</p>
      </details>
      <a className="edu-project-review" href="/reviews">Отзывы учеников</a>
    </section>
    <details className="mb-4">
      <summary className="cursor-pointer font-bold">Что входит в проект</summary>
      <div className="mt-4 grid gap-5 md:grid-cols-3">
        <div><h3 className="font-bold">Учебная платформа</h3><p>Курсы знакомят с геологией, добычей и промышленными технологиями. После уроков можно проверить себя тестом и вернуться к пройденному материалу.</p></div>
        <div><h3 className="font-bold">Инженерная практика</h3><p>В тренажёрах можно менять исходные параметры и сравнивать результаты. VR и AR дополняют объяснения, но не заменяют практику на производстве.</p></div>
        <div><h3 className="font-bold">Командные проекты</h3><p>В проектах ученики распределяют задачи, обсуждают решения, собирают материалы и готовят работу к защите.</p></div>
      </div>
    </details>
    <details>
      <summary className="cursor-pointer font-bold">Авторы проекта</summary>
      <p className="my-4">Кирилл Пестриков и Антон Морозов, Роснефть-класс школы № 1, Пойковский. Научный руководитель — Александр Валерьевич Рахманов.</p>
    </details>
  </section>;
}
const MainPage: React.FC<{
  onLogin: () => void;
  onRegister: () => void;
}> = ({ onLogin, onRegister }) => {
  return (
    <div className="academy" id="top">
      <Header onLogin={onLogin} onRegister={onRegister} />
      
      <main className="flex-grow">
        <HeroSection />
        <CtaSection onLogin={onLogin} onRegister={onRegister} />
        <section className="editorial edu-home-learning" aria-labelledby="edu-home-learning">
          <p className="kicker">Обучение</p>
          <h2 id="edu-home-learning">Чему мы обучаем</h2>
          <LearningDirections/>
          <Link className="edu-home-learning__link" to="/courses">О направлениях и доступе к курсам</Link>
        </section>
        <AboutProjectSection />

        <PartnersSection />
      </main>
      
      
      <Footer />
    </div>
  );
};

export default MainPage;




