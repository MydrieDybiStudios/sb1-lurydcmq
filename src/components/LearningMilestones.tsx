import {Award, BookOpenCheck, CheckCircle, Lock} from 'lucide-react';
import {learningMilestones} from '../lib/learningMilestones';

export default function LearningMilestones({courseIds,earnedCourses,xp}:{courseIds:number[];earnedCourses:Set<number>;xp:number|null}){
  const data=learningMilestones(courseIds,earnedCourses,xp);
  return <section className="mt-12 rounded-2xl border border-sky-100 bg-[#f5fafc] p-5 sm:p-7" aria-labelledby="learning-milestones">
    <h3 id="learning-milestones" className="text-xl font-extrabold text-slate-900">Вехи обучения</h3>
    <p className="mt-1 text-sm text-slate-700">По подтверждённым результатам. Эти вехи не начисляют дополнительные XP.</p>
    <h4 className="mt-5 mb-2 font-bold text-slate-900">Опыт</h4>
    <ul className="grid gap-2 sm:grid-cols-3">
      {data.xp.map(({goal,earned})=><li data-mile-earned={earned===true||undefined} key={goal} className="rounded-xl border border-slate-200 bg-white p-3 text-slate-900">
        <strong className="flex items-center gap-2"><Award size={18} aria-hidden="true"/> {goal} XP</strong>
        <span className="mt-1 flex items-center gap-2 text-sm text-slate-700">
          {earned===true?<><CheckCircle size={15} aria-hidden="true"/>Получено</>:earned===null?'Нет данных об XP':<><Lock size={15} aria-hidden="true"/>{xp??0} из {goal} XP</>}
        </span>
      </li>)}
    </ul>
    <h4 className="mt-5 mb-2 font-bold text-slate-900">Учебные блоки</h4>
    <ul className="grid gap-2 sm:grid-cols-3">
      {data.blocks.map(block=><li key={block.key} data-mile-earned={block.available&&block.done===block.total||undefined} className="rounded-xl border border-slate-200 bg-white p-3 text-slate-900">
        <strong className="flex items-center gap-2"><BookOpenCheck size={18} aria-hidden="true"/>{block.title}</strong>
        <span className="mt-1 block text-sm text-slate-700">Курсы {block.from}–{block.to} · {block.available?block.done===block.total?'Получено':block.done+' из '+block.total:'Блок ещё не полностью открыт'}</span>
      </li>)}
    </ul>
  </section>;
}
