import { ArrowRight, GraduationCap, Laptop, Users, Star, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { FieldCopy } from './SectionIntro';
import './landing.css';

const paths = [
  { Icon: GraduationCap, title: 'Профильные курсы', text: 'От основ до современных технологий', to: '/courses' },
  { Icon: Laptop, title: 'Инженерные симуляторы', text: 'Практика на цифровых моделях', to: '/simulators' },
  { Icon: Users, title: 'Исследовательские проекты', text: 'Командная работа и обмен опытом', to: '/projects' },
  { Icon: Star, title: 'Развитие в отрасли', text: 'Выбор профессии и направления', to: '/career-test' },
];

export default function HeroSection() {
  return <>
    <section className="field" aria-labelledby="academy-title">
      <picture>
        <source media="(max-width: 700px)" srcSet="/images/rig-960.webp" />
        <img src="/images/rig-1751.webp" alt="" width="1751" height="898" />
      </picture>
      <svg className="strata" viewBox="0 0 1000 510" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <pattern id="paper" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M24 0H0V24" stroke="#fff" strokeOpacity=".21" strokeWidth=".6" fill="none"/>
          </pattern>
        </defs>
        <path fill="url(#paper)" d="M200 421Q360 337 480 348T717 310L1000 312V480H200Z"/>
        {Array.from({length:6}, (_,i) => <path key={i} transform={'translate(0 '+i*4+')'} d="M30 453Q270 396 400 364T630 320T830 313T1000 307" stroke="white" strokeWidth=".5" opacity=".22" fill="none"/>)}
        <path d="M717 302V411" stroke="#ffcb69" strokeWidth="1.4" className="well"/>
        <path d="M600 124h16m-8 -8v16M867 215h22m-11 -11v22M603 253h10m-5 -5v10" stroke="white" opacity=".8"/>
        <g fill="white" fontSize="8">
          {['0 м','1 000 м','2 000 м','3 000 м'].map((label,i)=><g key={label} transform={'translate(922 '+(332+i*29)+')'}>
            <path d={i===3?'M0 0h6':'M6 0H0V29'} stroke="white" strokeWidth=".5" fill="none"/>
            <text x="10" y="3">{label}</text>
          </g>)}
        </g>
      </svg>
      <FieldCopy id="academy-title" label="Технологическая академия Югры"
        title={<>Цифровая<br/> образовательная среда<br/> <span>Югра.нефть</span></>}
        description={<>Современное инженерное образование<br/> для нефтегазовой отрасли</>}>
        <Link to="/courses">Посмотреть курсы <ArrowRight/></Link>
        <a href="#about">О платформе <Play size={19}/></a>
      </FieldCopy>
      <div className="directions">
        {paths.map(({Icon,title,text,to})=>{
          const content = <><Icon strokeWidth={1.35}/><span><strong>{title}</strong>{text}</span></>;
          return to.startsWith('#') ? <a key={to} href={to}>{content}</a> : <Link state={{fromHome:true}} key={to} to={to}>{content}</Link>;
        })}
      </div>
    </section>
  </>;
}
