import {Link,useLocation,useSearchParams} from 'react-router-dom';
import {BookOpen,ClipboardList,GraduationCap,Wrench} from 'lucide-react';
import './connected.css';
import './admissions-guide.css';

const university='https://sveden.ugrasu.ru/abitur/bachelor/';
const surgu='https://abiturient.surgu.ru/navigator-postupleniya/bakalavriat-spetsialitet1/spetsialitet1';
const college='https://nik.ugrasu.ru/enrolle/kontrolnye-tsifry-priema-spo/';
const rules='https://sveden.ugrasu.ru/sveden/files/rip/Prikaz_osn._%28LNA%29_No1-26_ot_19.01.2026_Ob_utverghdenii_Pravil_priema_na_obuchenie_po_programmam_vyssheg.pdf';
const quota='https://sveden.ugrasu.ru/sveden/files/tru/Prikaz_osn._No1-756_ot_23.04.2026_Ob_utverghdenii_kontrolynyx_cifr_priema_na_obuchenie_po_programmam_v.pdf';
const collegeRules='https://nik.ugrasu.ru/upload/Правила%20приема%20СПО%202026%20г..pdf';

const tracks=[
  {id:'universities',label:'Вузы',step:'01',badge:'После 11-го класса',detail:'Инженерные программы бакалавриата и специалитета',icon:GraduationCap},
  {id:'colleges',label:'Колледжи',step:'02',badge:'После 9-го или 11-го',detail:'Промышленные специальности и практика',icon:Wrench},
  {id:'ege',label:'ЕГЭ',step:'03',badge:'Подготовка к экзаменам',detail:'Демоверсии, задания и учебный план',icon:ClipboardList}
] as const;

export default function UniversitiesPage(){
  const [params]=useSearchParams();
  const {hash}=useLocation();
  const mode=params.get('view') ?? (hash==='#admission-ege'?'ege':null);
  const selected=tracks.find(track=>track.id===mode)??tracks[0];
  return <main className="connected admissions-guide">
    <div className="wrap admissions-guide-wrap">
      <header className="admissions-cover">
        <p className="admissions-chapter"><BookOpen size={17} aria-hidden="true"/> Навигатор поступления</p>
        <h1>Вузы, колледжи и ЕГЭ</h1>
        <p>Выберите, что вам нужно сейчас: сравнить вузы, найти колледж после школы или подготовиться к экзаменам.</p>
        <Link to="/career-test">Не знаете с чего начать? Тест профориентации </Link>
      </header>
      <nav className="admissions-tracks" aria-label="Маршруты поступления">
        {tracks.map(({id,label,step,badge,detail,icon:Icon})=><Link key={id} to={'?view='+id} aria-current={selected.id===id?'page':undefined} preventScrollReset>
          <span className="admissions-track-icon"><Icon size={21} aria-hidden="true"/></span><span className="admissions-track-step">{step}</span>
          <span className="admissions-track-name">{label}</span><span className="admissions-track-badge">{badge}</span><span className="admissions-track-detail">{detail}</span>
        </Link>)}
      </nav>
      <div className="admissions-pane">
        <aside className="admissions-note">
          <p>Кампания · 2027</p>
          <h2>Проверьте условия своего набора</h2>
          <p>Архивные цифры относятся к кампании 2026 года. Предметы, сроки и бюджетные места на 2027 год сверяйте с опубликованными документами выбранного вуза или колледжа.</p>
          <small>Проверено 14 декабря 2026 года</small>
        </aside>
        <div className="admissions-materials" aria-label={'Материалы: '+selected.label}>
          {selected.id==='universities' && <>
            <section className="sheet admissions-lead">
              <p className="admissions-chapter">Маршрут 01 · Высшее образование</p><h2 id="admission-route">Вуз после 11-го класса</h2>
              <p>Сравните нефтегазовое дело, геологию и смежные инженерные направления. Выпишите обязательные и альтернативные ЕГЭ, сроки подачи и варианты конкурса для своей программы.</p>
              <div className="actions mt-4"><a className="subtle" href={university}>Приёмная комиссия ЮГУ</a><a className="subtle" href={surgu}>Приёмная комиссия СурГУ</a></div>
            </section>
<section className="sheet my-6">
        <h2 id="admission-schools">Где искать программы в Югре</h2>
        <div className="edu-admission-grid">
          <article><h3>Югорский государственный университет</h3><p>Начните с направления «Нефтегазовое дело»: сравните учебные планы. В них есть геология и физика пласта, проектирование скважин, промысловые данные и автоматизация.</p><a className="subtle" href="https://sveden.ugrasu.ru/sveden/education/eduaccred/">Программы и учебные планы</a></article>
          <article><h3>Сургутский государственный университет</h3><p>В навигаторе сопоставьте программы бакалавриата и специалитета с интересами: инженерия, цифровые технологии или естественные науки. Предметы и места смотрите для конкретного набора.</p><a className="subtle" href={surgu}>Навигатор абитуриента</a></article>
          
        </div>
        <p className="note">Названия программ помогают с выбором. Актуальные места, сроки и вступительные испытания проверяйте в документах приёмной кампании.</p>
      </section>
<section className="sheet my-6">
        <h2>За пределами Югры</h2><p className="note">Пять вариантов для сравнения. Правила приёма и ЕГЭ сверяйте на сайтах вузов.</p>
        <div className="edu-admission-grid">
          <article><small>Тюмень</small><h3>Тюменский индустриальный университет</h3><p>Посмотрите профили по бурению, добыче или трубопроводному транспорту.</p><a className="subtle" href="https://tyuiu.ru/abitur/bachelor/">Бакалавриат и специалитет</a></article>
          <article><small>Москва</small><h3>РГУ нефти и газа имени И. М. Губкина</h3><p>Сравните технические направления и правила приёма бакалавриата и специалитета.</p><a className="subtle" href="https://priem.gubkin.ru/">Приёмная кампания</a></article>
          <article><small>Уфа</small><h3>Уфимский нефтяной технический университет</h3><p>У горно-нефтяного факультета есть материалы о программах по разведке, бурению и разработке месторождений.</p><a className="subtle" href="https://rusoil.net/ru/page/gorno-neftyanoy-fakultet-gnf">Горно-нефтяной факультет</a></article>
          <article><small>Томск</small><h3>Томский политехнический университет</h3><p>Сравните разработку месторождений, транспортировку и хранение нефти и газа.</p><a className="subtle" href="https://tpu.ru/abiturient/">Официальный каталог</a></article>
          <article><small>Пермь</small><h3>Пермский Политех</h3><p>Проверьте наличие «Нефтегазового дела» в своей кампании: ниже официальный пример конкурсной группы 2026 года.</p><a className="subtle" href="https://abiturient.pstu.ru/list/2026/1/2/1978/b/o">Архив конкурса 2026</a></article>
        </div>
      </section>
            <details className="admissions-archive"><summary>Архив приёма в вуз · 2026/27</summary>
<article className="sheet">
          <small>Бакалавриат · ЮГУ</small>
          <h2>21.03.01 Нефтегазовое дело</h2>
          <dl className="space-y-3">
            <div><dt className="font-bold">Минимальные баллы по предметам</dt><dd>В таблице ЮГУ указаны математика — 39, русский язык — 40, физика — 39, информатика и ИКТ — 44. Допустимую комбинацию проверьте в правилах приёма выбранной программы.</dd></div>
            <div><dt className="font-bold">Бюджет</dt><dd>В приказе ЮГУ от 23 апреля 2026 года для очной формы указано 30 федеральных мест по графе «Общая квота». Распределение по особой, отдельной и целевой квотам приведено в приказе.</dd></div>
            <div><dt className="font-bold">Подача документов по правилам 2026 года</dt><dd>С 20 июня по 25 июля для поступающих без испытаний в вузе. Для поступающих с испытаниями в вузе срок подачи завершался 15 июля.</dd></div>
          </dl>
          <div className="actions mt-4"><a className="subtle" href={university}>Таблица экзаменов</a><a className="subtle" href={rules}>Правила 2026/27</a><a className="subtle" href={quota}>Приказ о местах</a></div>
        </article>
            </details>
<section className="sheet">
        <h2>Минимум и проходной балл</h2>
        <p>Минимум устанавливается по каждому вступительному испытанию для участия в конкурсе. Исторический проходной балл отражает итог конкурса конкретного года и условий приёма. Его сверяют с опубликованными результатами зачисления.</p>
      </section>
          </>}
          {selected.id==='colleges' && <>
            <section className="sheet admissions-lead">
              <p className="admissions-chapter">Маршрут 02 · Среднее профессиональное образование</p><h2>Колледж после 9-го или 11-го класса</h2>
              <p>Проверьте, на какой базе принимают, сколько длится обучение, как считают конкурс аттестатов и где проходит практика.</p>
              <a className="subtle mt-4" href={college}>Документы Индустриального института</a>
            </section>
            <section className="sheet"><div className="edu-admission-grid">
<article><h3>Колледжи и техникумы Югры</h3><p>Сравните геологию и разведку, бурение и эксплуатацию месторождений. Ищите подходящий филиал, формат практики и условия приёма после 9-го и 11-го классов.</p><a className="subtle" href="https://inteh.ugrasu.ru/professionalitet/spetsialnosti-realizuemye-v-ramkakh-fp-professionalitet.php">Программы и учебные площадки</a></article>
            </div></section>
            <details className="admissions-archive"><summary>Архив приёма в колледж · 2026/27</summary>
<article className="sheet">
          <small>СПО · Индустриальный институт ЮГУ</small>
          <h2>Промышленные специальности</h2>
          <ul className="list-disc pl-5">
            <li>21.02.01 Разработка и эксплуатация нефтяных и газовых месторождений — 40 мест по графе РФ и 20 по графе ХМАО.</li>
            <li>21.02.02 Бурение нефтяных и газовых скважин — 50 мест по графе ХМАО.</li>
            <li>15.02.17 Обслуживание и ремонт промышленного оборудования — 25 мест по графе РФ.</li>
            <li>13.02.12 Электрические станции, сети, релейная защита и автоматизация — 50 мест по графе ХМАО.</li>
          </ul>
          <p className="text-sm mt-2">План СПО на 2026/27 учебный год проверен 14 декабря 2026 года. Внебюджетные места в числа выше не включены.</p>
          <p className="mt-4">Основной приём документов в 2026 году шёл с 20 июня по 15 августа до 12:00 по Москве. Условия конкурса по аттестату приведены в правилах СПО.</p>
          <div className="actions mt-4"><a className="subtle" href={college}>План приёма СПО</a><a className="subtle" href={collegeRules}>Правила СПО 2026</a></div>
        </article>
            </details>
          </>}
          {selected.id==='ege' && <>
            <section className="sheet admissions-lead">
              <p className="admissions-chapter">Маршрут 03 · Экзамены</p>
              <h2>С чего начать подготовку</h2><p>Выпишите предметы для своих программ, затем проверьте темы и потренируйтесь на официальных заданиях.</p>
<h3 className="mt-5 font-bold">План подготовки к ЕГЭ</h3>
        <ol className="mt-2 list-decimal pl-5 space-y-2"><li>Составьте список программ и таблицу требований по предметам.</li><li>Решите демоверсию ФИПИ на время и отметьте темы, на которых теряете баллы.</li><li>Потренируйте эти темы по открытому банку, затем повторите полный вариант.</li></ol>
            </section>
<section className="sheet my-6">
        <small>ФИПИ · ЕГЭ 2027</small>
        <h2 id="admission-ege">Подготовка к экзаменам</h2>
        <div className="grid gap-4 md:grid-cols-2 mt-4">
          <a className="block p-5 bg-amber-50 border border-amber-200 rounded-2xl hover:border-amber-500" href="https://fipi.ru/ege/demoversii-specifikacii-kodifikatory">
            <strong>Демоверсии и критерии</strong>
            <p className="mt-2">Откройте комплект 2027 года по выбранному предмету. В спецификации проверьте структуру работы, в кодификаторе — перечень тем.</p>
          </a>
          <a className="block p-5 bg-slate-50 border rounded-2xl hover:border-amber-500" href="https://fipi.ru/ege/otkrytyy-bank-zadaniy-ege">
            <strong>Открытый банк заданий</strong>
            <p className="mt-2">Выберите предмет и потренируйтесь на заданиях по темам, в которых ошиблись при решении демоверсии.</p>
          </a>
        </div>
      </section>
<section className="sheet">
        <h2>Минимум и проходной балл</h2>
        <p>Минимум устанавливается по каждому вступительному испытанию для участия в конкурсе. Исторический проходной балл отражает итог конкурса конкретного года и условий приёма. Его сверяют с опубликованными результатами зачисления.</p>
      </section>
          </>}
        </div>
      </div>
    </div>
  </main>;
}
