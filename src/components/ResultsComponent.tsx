import { useState } from 'react';
import { Award, CheckCircle, RotateCcw } from 'lucide-react';
import { downloadCourseCertificate } from '../lib/courseCertificates';
import { getIssuedCertificate, type LearningResult } from '../lib/assessment';
import { supabase } from '../lib/supabaseClient';

interface ResultsComponentProps {
  results: LearningResult | null;
  courseName: string;
  courseId: number;
  onClose: () => void;
  onRestart: () => void;
}

export default function ResultsComponent({results,courseName,courseId,onClose,onRestart}:ResultsComponentProps){
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  if(!results)return null;
  const {score,total,percentage,passed,practice,certificate_id}=results;
  const download=async()=>{
    if(!certificate_id || busy)return;
    setBusy(true);setMessage('');
    try{
      const {data:{user}}=await supabase.auth.getUser();
      if(!user)throw new Error('Войдите, чтобы скачать сертификат.');
      const record=await getIssuedCertificate(courseId);
      await downloadCourseCertificate(user.id,courseId,record.holder_name||'Участник',record.course_name,record);
    }catch(error){setMessage(error instanceof Error?error.message:'Не удалось скачать сертификат.');}
    finally{setBusy(false);}
  };
  return <div className="p-6 text-center">
    <div className="flex justify-center mb-4">
      <div className={passed?'rounded-full p-4 bg-amber-100 text-amber-700':'rounded-full p-4 bg-red-100 text-red-700'}>
        {passed?<CheckCircle size={42} aria-hidden="true"/>:<span className="text-3xl" aria-hidden="true">!</span>}
      </div>
    </div>
    <h3 className="text-2xl font-bold mb-2">{practice?'Результат тренировки':passed?'Курс завершён':'Тест не пройден'}</h3>
    <p className="text-gray-700 mb-4">«{courseName}»: правильных ответов {score} из {total} ({percentage}%).</p>
    <progress className="w-full mb-4" max={100} value={percentage} aria-label="Правильных ответов"/>
    {practice?<p className="mb-4">Тренировочная попытка не записывается и не даёт сертификат.</p>
      :!passed?<p className="mb-4">Для завершения нужно не менее 70%. Вернитесь к материалу и попробуйте снова.</p>
      :<p className="mb-4">Результат проверен и сохранён сервером.</p>}
    {passed && certificate_id && <button type="button" disabled={busy} onClick={download}
      className="bg-yellow-500 hover:bg-yellow-600 disabled:opacity-60 text-black font-medium py-2 px-6 rounded-lg flex items-center gap-2 mx-auto mb-5">
      <Award size={19} aria-hidden="true"/>{busy?'Готовим PDF…':'Получить сертификат'}
    </button>}
    {message && <p className="text-red-700 mb-4" role="alert">{message}</p>}
    <div className="flex flex-wrap justify-center gap-3 mt-5 border-t border-gray-200 pt-4">
      <button type="button" onClick={onRestart} className="flex items-center gap-2 bg-gray-200 text-gray-800 font-medium py-2 px-5 rounded-lg">
        <RotateCcw size={17} aria-hidden="true"/>Пройти снова
      </button>
      <button type="button" onClick={onClose} className="bg-gray-800 text-white font-medium py-2 px-5 rounded-lg">Вернуться к курсам</button>
    </div>
  </div>;
}
