import { useId, useState } from 'react';
import type { Question } from '../types/course';
import { AlertCircle } from 'lucide-react';

interface TestComponentProps {
  test: { title: string; questions: Pick<Question,'question'|'options'>[] };
  onSubmit: (answers:number[])=>void;
}

export default function TestComponent({test,onSubmit}:TestComponentProps) {
  const group=useId();
  const [answers,setAnswers]=useState<number[]>(Array(test.questions.length).fill(-1));
  const [current,setCurrent]=useState(0);
  const [showError,setShowError]=useState(false);
  const question=test.questions[current];
  if (!question) return <p role="status">Для этой программы пока нет теста.</p>;
  const last=current===test.questions.length-1;
  const go=(next:number)=>{setCurrent(next);setShowError(false);};
  const advance=()=>{
    if(answers[current]<0){setShowError(true);return;}
    if(!last){go(current+1);return;}
    const missing=answers.findIndex(value=>value<0);
    if(missing!==-1){setCurrent(missing);setShowError(true);return;}
    onSubmit(answers);
  };
  return <div className="test-component">
    <h4 className="text-xl font-bold mb-4">{test.title}</h4>
    <div className="flex flex-wrap justify-center gap-2 mb-5" aria-label="Навигация по вопросам">
      {test.questions.map((_, i)=><button key={i} type="button" aria-current={i===current?'step':undefined}
        className={'w-8 h-8 rounded-full '+(i===current?'bg-yellow-500':answers[i]>=0?'bg-yellow-100':'bg-gray-100')}
        aria-label={'Вопрос '+(i+1)+(answers[i]>=0?', ответ выбран':'')}
        onClick={()=>go(i)}>{i+1}</button>)}
    </div>
    <fieldset className="mb-5 space-y-3">
      <legend className="text-lg font-bold mb-3">Вопрос {current+1}: {question.question}</legend>
      {question.options.map((option,i)=><label key={i}
        className={'flex gap-3 items-center p-3 border rounded-lg cursor-pointer '+(answers[current]===i?'border-yellow-500 bg-yellow-50':'border-gray-200')}>
        <input type="radio" name={group+'-'+current} checked={answers[current]===i} onChange={()=>{setAnswers(old=>old.map((value,j)=>j===current?i:value));setShowError(false);}}/>
        <span>{option}</span>
      </label>)}
    </fieldset>
    {showError&&<p role="alert" className="flex items-center gap-2 text-red-700 mb-4">
      <AlertCircle size={18} aria-hidden="true"/>Выберите ответ, чтобы продолжить.
    </p>}
    <div className="flex flex-wrap justify-between gap-3">
      <button type="button" disabled={current===0} className="bg-gray-200 text-gray-800 disabled:opacity-50 font-medium py-2 px-4 rounded-lg"
        onClick={()=>go(current-1)}>Предыдущий вопрос</button>
      <button type="button" className="bg-yellow-500 hover:bg-yellow-600 text-black font-medium py-2 px-5 rounded-lg"
        onClick={advance}>{last?'Завершить тест':'Следующий вопрос'}</button>
    </div>
  </div>;
}
