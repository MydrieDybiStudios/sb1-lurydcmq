import SectionIntro from '../components/SectionIntro';
import CabinetCardHeading from '../components/CabinetCardHeading';
// src/pages/CareerTestPage.tsx

import React, { useState, useEffect } from 'react';
import './public-pathways.css';
import './career-refinement.css';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, RotateCcw, Briefcase } from 'lucide-react';
import { testQuestions } from '../data/careerTestData';
import { directions } from '../data/directionsData';
import { professions } from '../data/professionsData';

const CareerTestPage: React.FC = () => {
  const navigate = useNavigate();
  function leaveTest() {
    if (typeof window.history.state?.idx === 'number' && window.history.state.idx > 0) navigate(-1);
    else navigate('/');
  }
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [showResult, setShowResult] = useState(false);
  const [resultDirection, setResultDirection] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);


  const handleAnswer = (answerIndex: number) => {
    const newAnswers = [...answers];
    newAnswers[currentQuestion] = answerIndex;
    setAnswers(newAnswers);
  };

  const handleNext = () => {
    if (answers[currentQuestion] === undefined) {
      alert('Пожалуйста, выберите ответ');
      return;
    }
    if (currentQuestion < testQuestions.length - 1) {
      setCurrentQuestion(currentQuestion + 1);
      requestAnimationFrame(()=>document.getElementById('career-question')?.focus());
    } else {
      calculateResult();
    }
  };

  const handlePrev = () => {
    if (currentQuestion > 0) {
      setCurrentQuestion(currentQuestion - 1);
      requestAnimationFrame(()=>document.getElementById('career-question')?.focus());
    }
  };

  const calculateResult = () => {
    setLoading(true);
    // Суммируем веса по направлениям
    const totalWeights: { [key: string]: number } = {};
    answers.forEach((answerIdx, qIdx) => {
      const answer = testQuestions[qIdx].answers[answerIdx];
      Object.entries(answer.weights).forEach(([dir, weight]) => {
        totalWeights[dir] = (totalWeights[dir] || 0) + weight;
      });
    });

    // Находим направление с максимальным весом
    let maxDir = '';
    let maxWeight = -1;
    Object.entries(totalWeights).forEach(([dir, weight]) => {
      if (weight > maxWeight) {
        maxWeight = weight;
        maxDir = dir;
      }
    });

    setResultDirection(maxDir);
    setShowResult(true);
    setLoading(false);


  };

  const resetTest = () => {
    setCurrentQuestion(0);
    setAnswers([]);
    setShowResult(false);
    setResultDirection(null);
    requestAnimationFrame(()=>{window.scrollTo(0,0);document.getElementById('career-question')?.focus({preventScroll:true});});
  };

  const goToCourses = () => navigate('/cabinet#courses');

  useEffect(() => {
    if (!showResult || !resultDirection) return;
    const frame = requestAnimationFrame(() => {
      window.scrollTo(0,0);
      document.getElementById('career-result')?.focus({preventScroll:true});
    });
    return () => cancelAnimationFrame(frame);
  },[showResult,resultDirection]);
  const directionName = resultDirection
    ? directions.find(d => d.id === resultDirection)?.name
    : '';

  const recommendedProfessions = resultDirection
    ? professions.filter(p => p.direction === resultDirection)
    : [];

  if (showResult && resultDirection) {
    return (
      <main className="pathways-result">
        <SectionIntro id="career-result" focusable label="Результат профориентации" title={directionName ?? 'Ваше направление'}
          description="Посмотрите профессии, которые ближе к вашим ответам. Результат ничего не меняет в профиле: направление можно сменить отдельно в кабинете.">
          <button type="button" onClick={goToCourses}>Перейти к курсам <Briefcase size={19}/></button>
          <button type="button" onClick={resetTest}>Пройти заново <RotateCcw size={18}/></button>
          <button type="button" onClick={leaveTest}><ArrowLeft size={18}/>Выйти из теста</button>
        </SectionIntro>
        <div className="pathways-wrap pathways-result-cards">
          <section className="study-showcase pathways-result-lead">
            <CabinetCardHeading icon={<Briefcase size={21}/>}>Подходящие профессии</CabinetCardHeading>
            {recommendedProfessions.map(prof => (
              <article key={prof.id}><h3>{prof.title}</h3><p>{prof.description}</p>
              <dl><div><dt>Зарплата</dt><dd>{prof.salary}</dd></div><div><dt>Образование</dt><dd>{prof.education}</dd></div></dl>
              {!!prof.skills?.length && <p><strong>Навыки:</strong> {prof.skills.join(' · ')}</p>}</article>
            ))}
            <footer><Link to="/universities">Вузы, колледжи и ЕГЭ</Link></footer>
          </section>
        </div>
      </main>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-yellow-500 mx-auto"></div>
          <p className="mt-4 text-gray-600">Анализируем ваши ответы...</p>
        </div>
      </div>
    );
  }

  const question = testQuestions[currentQuestion];
  return (
    <main className="pathways-career">
      <div className="pathways-wrap pathways-career-grid">
        <aside className="pathways-guide">
          <button className="pathways-exit" type="button" onClick={leaveTest}><ArrowLeft size={17}/> Выйти из теста</button>
          <Link to="/universities">Вузы, колледжи и ЕГЭ</Link>
          <p className="pathways-eyebrow">ПРОФОРИЕНТАЦИЯ · ЮГРА.НЕФТЬ</p>
          <h1>Какое направление вам ближе?</h1>
          <p>Отвечайте по интересу, а не по тому, какой вариант кажется правильным. В конце получите направление для старта и список профессий.</p>
          <ol aria-label="Ход теста">
            {testQuestions.map((_,i)=><li key={i} aria-current={i===currentQuestion?'step':undefined} data-answered={answers[i]!==undefined}>{i+1}</li>)}
          </ol>
          <label className="career-completion"><span>{answers.filter(answer=>answer!==undefined).length} из {testQuestions.length} ответов</span><progress max={testQuestions.length} value={answers.filter(answer=>answer!==undefined).length}/></label>
        </aside>
        <section className="pathways-question" aria-labelledby="career-question">
          <div className="career-question-top"><p className="pathways-eyebrow">Вопрос {currentQuestion+1} из {testQuestions.length}</p><span>Выберите один ответ</span></div>
          <h2 id="career-question" tabIndex={-1}>{question.question}</h2>
          <div className="pathways-options" role="group" aria-labelledby="career-question">
            {question.answers.map((answer,idx)=><button key={idx} type="button" aria-pressed={answers[currentQuestion]===idx} onClick={()=>handleAnswer(idx)}>
              <span aria-hidden="true">{String.fromCharCode(65+idx)}</span>{answer.text}
            </button>)}
          </div>
          <div className="pathways-step-actions">
            <button type="button" onClick={handlePrev} disabled={currentQuestion===0}><ArrowLeft size={18}/>Назад</button>
            <button type="button" onClick={handleNext} disabled={answers[currentQuestion]===undefined}>{currentQuestion===testQuestions.length-1?'Завершить':'Далее'}<ArrowRight size={18}/></button>
          </div>
        </section>
      </div>
    </main>
  );
};

export default CareerTestPage;