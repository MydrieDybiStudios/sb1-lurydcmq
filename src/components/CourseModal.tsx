// src/components/CourseModal.tsx
import React, { useState, useEffect } from 'react';
import { X, ArrowLeft, ArrowRight, Play } from 'lucide-react';
import {LessonPractice} from './LessonPractice';
import CourseContent from './CourseContent';
import CourseCover from './CourseCover';
import {courseLessonNote} from '../data/courseLessonNotes';
import TestComponent from './TestComponent';
import ResultsComponent from './ResultsComponent';
import VideoModal from './VideoModal'; // Импортируем VideoModal
import { Course } from '../types/course';
import { openAssessment, submitAssessment, type Assessment, type LearningResult } from '../lib/assessment';
import { keepModalFocus, useNativeModal } from '../lib/nativeModal';

const Toast: React.FC<{
  message: string;
  type?: 'success' | 'error';
  onClose: () => void;
  duration?: number;
}> = ({ message, type = 'success', onClose, duration = 3000 }) => {
  useEffect(() => {
    const timer = setTimeout(onClose, duration);
    return () => clearTimeout(timer);
  }, [onClose, duration]);

  return (
    <div
      className={`fixed top-5 right-5 min-w-[220px] px-4 py-2 rounded-lg shadow-lg text-white font-medium transition-transform transform ${
        type === 'success' ? 'bg-green-500' : 'bg-red-500'
      }`}
    >
      {message}
    </div>
  );
};

interface CourseModalProps {
  isOpen: boolean;
  onClose: () => void;
  course: Course | null;
  initialLesson?: number;
  onLessonChange?: (index:number)=>void;
}

const CourseModal: React.FC<CourseModalProps> = ({ isOpen, onClose, course, initialLesson = 0, onLessonChange }) => {
  const [currentLessonIndex, setCurrentLessonIndex] = useState(initialLesson);
  const [isTestMode, setIsTestMode] = useState(false);
  const [isResultsMode, setIsResultsMode] = useState(false);
  const [testResults, setTestResults] = useState<LearningResult | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success' | 'error'>('success');
  const [saving,setSaving]=useState(false);
  const [saveError,setSaveError]=useState('');
  const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);

  const [assessment,setAssessment]=useState<Assessment|null>(null);
  const [testError,setTestError]=useState('');
  const [testLoad,reloadTest]=useState(0);
  const attempt=React.useRef<{nonce:string;answers:string}|null>(null);
  const generation=React.useRef(0);
  const assessed=course?.assessed;
  const courseId=course?.id;
  useEffect(()=>{
    if(!isOpen || !isTestMode || !assessed || courseId===undefined)return;
    const controller=new AbortController();
    setAssessment(null);setTestError('');
    void openAssessment(courseId,AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])).then(value=>{
      if(!controller.signal.aborted)setAssessment(value);
    }).catch((error:Error)=>{
      if(!controller.signal.aborted)setTestError(error.message);
    });
    return ()=>controller.abort();
  },[courseId,assessed,isOpen,isTestMode,testLoad]);

  const handleTestSubmit = async (answers:number[]) => {
    if(!course || saving || !answers.length)return;
    setSaveError('');
    if(!course.assessed){
      const total=course.test.questions.length;
      const score=answers.filter((answer,i)=>answer===course.test.questions[i]?.correct).length;
      if(total!==answers.length)return;
      setTestResults({score,total,percentage:Math.floor(score*100/total),passed:score*100>=70*total,certificate_id:null,practice:true});
      setIsTestMode(false);setIsResultsMode(true);
      return;
    }
    if(!assessment)return;
    const active=generation.current;
    setSaving(true);
    try {
      const key=JSON.stringify(answers);
      if(attempt.current?.answers!==key)attempt.current={nonce:crypto.randomUUID(),answers:key};
      const result=await submitAssessment(course.id,assessment.revision,attempt.current.nonce,answers);
      if(active!==generation.current)return;
      setTestResults(result);
      setIsTestMode(false);
      setIsResultsMode(true);
      setToastType('success');
      setToastMessage('Результат сохранён');
    } catch(error) {
      if(active===generation.current)setSaveError(error instanceof Error?error.message:'Не удалось сохранить результат.');
    } finally {
      if(active===generation.current)setSaving(false);
    }
  };

  const handleRestart = () => {
    attempt.current=null;setAssessment(null);setSaveError('');
    onLessonChange?.(0);
    setCurrentLessonIndex(0);
    setIsTestMode(false);
    setIsResultsMode(false);
    setTestResults(null);
    setToastMessage(null);
  };

  const handleNextLesson = () => {
    if (!course) return;
    if (currentLessonIndex < course.lessons.length - 1) {
      onLessonChange?.(currentLessonIndex+1);
      setCurrentLessonIndex((prev) => prev + 1);
    } else {
      setIsTestMode(true);
    }
  };

  const handlePrevLesson = () => {
    if (currentLessonIndex > 0) {
      onLessonChange?.(currentLessonIndex-1);
      setCurrentLessonIndex((prev) => prev - 1);
    }
  };

  const dialog = useNativeModal(isOpen && !!course);
  const reader = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (!isOpen || !reader.current) return;
    reader.current.scrollTop = 0;
    reader.current.focus({preventScroll:true});
  }, [isOpen,currentLessonIndex,isTestMode,isResultsMode]);
  useEffect(() => {
    if (!isOpen) {
      generation.current+=1;
      attempt.current=null;setAssessment(null);setSaving(false);setSaveError('');setTestError('');
      setCurrentLessonIndex(0);
      setIsTestMode(false);
      setIsResultsMode(false);
      setTestResults(null);
      setToastMessage(null);
      setIsVideoModalOpen(false); // Сбрасываем состояние видео при закрытии
    }
  }, [isOpen]);

  const material=course?.lessons[currentLessonIndex];
  const note=material?.content.startsWith('<h5>Цель урока</h5>') ? undefined : courseLessonNote(course?.key,material?.title??'');
  const progressPercentage = course ? ((currentLessonIndex + 1) / course.lessons.length) * 100 : 0;

  if (!course) return null;

  // Если у курса есть свое видео, используем его
  const videoUrl = course.videoUrl || null;

  return (
    <>
      {/* Модальное окно с видео */}
      {videoUrl && !isTestMode && !isResultsMode && (
        <VideoModal
          isOpen={isVideoModalOpen}
          onClose={() => setIsVideoModalOpen(false)}
          videoUrl={videoUrl}
          videoTitle={course.title}
        />
      )}

      <dialog ref={dialog} className="edu-native-layer edu-course-layer" aria-label={course.title}
        onCancel={event => {event.preventDefault(); if (!isVideoModalOpen) onClose();}}
        onKeyDown={keepModalFocus}
        onClick={event => {if (event.target === event.currentTarget) onClose();}}>
        <div ref={reader} tabIndex={-1} className="lesson-reader edu-editorial-reader outline-none rounded-2xl shadow-xl w-full mx-2 md:mx-4 max-h-[92dvh] overflow-y-auto relative">
      {toastMessage && (
        <Toast message={toastMessage} type={toastType} onClose={() => setToastMessage(null)} />
      )}

          <button
            onClick={onClose}
            className="edu-reader-close"
            aria-label="Закрыть"
          >
            <X className="w-5 h-5" />
          </button>

          {isResultsMode ? (
            <ResultsComponent
              results={testResults}
              courseName={course.title}
              courseId={course.id}
              onClose={onClose}
              onRestart={handleRestart}
            />
          ) : (
            <div className="edu-reader-shell">
              <div className="edu-reader-course-name"><p>ЮГРА.НЕФТЬ · КУРС</p>
                <h3>{course.title}</h3>

              </div>

              {/* Кнопка для видео - показываем только если есть видео */}
              {videoUrl && !isTestMode ? (
                <div className="mb-6">
                  <button
                    onClick={() => setIsVideoModalOpen(true)}
                    className="w-full bg-gradient-to-r from-yellow-500 to-yellow-600 hover:from-yellow-600 hover:to-yellow-700 text-black font-bold py-4 px-6 rounded-xl transition transform hover:-translate-y-1 hover:shadow-xl flex items-center justify-center gap-3 shadow-lg border-2 border-yellow-400/30"
                  >
                    <Play className="w-5 h-5 fill-current" />
                    <span className="text-lg">Смотреть видеолекцию</span>
                  </button>
                </div>
              ) : null}

              <div className="edu-reader-progress" aria-hidden="true">
                <div
                  className="edu-reader-progress__fill"
                  style={{ width: `${isTestMode ? 100 : progressPercentage}%` }}
                ></div>
              </div>

              {isTestMode ? (
                <fieldset disabled={saving}>
                  {!course.assessed && <p className="mb-4 note">Тренировочный тест. Результат не сохраняется и сертификат не выдаётся.</p>}
                  {course.assessed && !assessment ? (testError
                    ? <p role="alert">{testError} <button type="button" className="underline" onClick={()=>reloadTest(i=>i+1)}>Повторить</button></p>
                    : <p role="status">Загружаем итоговый тест…</p>)
                    : <TestComponent test={assessment ?? course.test} onSubmit={handleTestSubmit} />}
                  {saving && <p role="status">Сохраняем результат…</p>}
                  {saveError && <p className="mt-3 bg-red-50 p-3 rounded-xl text-red-800" role="alert">{saveError}</p>}
                </fieldset>
              ) : (
                <div className="edu-lesson-layout">
                  <aside className="edu-lesson-outline" aria-label="Программа курса">
                    <CourseCover course={course}/>
                    <div className="edu-lesson-outline__body">
                      <h4>Программа курса</h4>
                      <ol>
                        {course.lessons.map((lesson, index) => (
                          <li key={index} aria-current={index === currentLessonIndex ? 'step' : undefined}>
                            <span aria-hidden="true">{index + 1}</span><span>{lesson.title}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </aside>
                  <article className="edu-lesson-reading">
                    <div className="edu-reader-mobile-cover"><CourseCover course={course}/></div>
                    <p className="edu-lesson-counter">Урок {currentLessonIndex + 1} из {course.lessons.length}</p>
                    <h4 className="edu-lesson-heading" data-lesson><span className="sr-only">{currentLessonIndex+1} / {course.lessons.length} · </span>{course.lessons[currentLessonIndex].title}</h4>
                    {note&&<p className="edu-lesson-goal"><strong>Цель урока</strong> {note.goal}</p>}
                    {note&&<h5 className="edu-lesson-subheading">Разбор темы</h5>}
                    <div className="edu-lesson-text"><CourseContent lesson={course.lessons[currentLessonIndex]} /></div>
                    {note&&<section className="edu-lesson-example">
                      <h5 className="edu-lesson-subheading">Пример с разбором</h5>
                      <p>{note.example}</p>
                      <p className="edu-lesson-takeaway"><strong>Что запомнить</strong> {note.takeaway}</p>
                    </section>}
                    <LessonPractice course={course} index={currentLessonIndex}/>
                    {course.lessons[currentLessonIndex+1]&&<p className="edu-lesson-next">Далее · {course.lessons[currentLessonIndex+1].title}</p>}
                  </article>
                </div>
              )}

              <div className="edu-reader-footer">
                {!isTestMode && (
                  <button
                    className={`edu-reader-prev ${
                      currentLessonIndex === 0 ? 'invisible' : 'visible'
                    }`}
                    onClick={handlePrevLesson}
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Назад</span>
                  </button>
                )}

                {!isTestMode && (
                  <button
                    className="edu-reader-next"
                    onClick={handleNextLesson}
                  >
                    <span>{currentLessonIndex === course.lessons.length - 1 ? 'Начать тест' : 'Далее'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </dialog>
    </>
  );
};

export default CourseModal;



