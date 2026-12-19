import { supabase } from './supabaseClient';
import type { Question } from '../types/course';
import type { CertificateRecord } from './courseCertificates';

export type Assessment = { title:string; revision:number; questions:Pick<Question,'question'|'options'>[] };
export type LearningResult = {score:number;total:number;percentage:number;passed:boolean;certificate_id:string|null;practice?:boolean};
export type LearningCertificate = CertificateRecord & {course_id:number;course_name:string;holder_name:string|null};

export async function openAssessment(courseId:number,signal:AbortSignal):Promise<Assessment>{
  const {data,error}=await supabase.rpc('edu_assessment_questions',{p_course_id:courseId}).abortSignal(signal);
  if(error || !data || !Number.isSafeInteger(data.revision) || !Array.isArray(data.questions) || data.questions.length<3){
    throw new Error('Не удалось загрузить итоговый тест. Проверьте вход и подключение.');
  }
  return data as Assessment;
}
export async function submitAssessment(courseId:number,revision:number,nonce:string,answers:number[]):Promise<LearningResult>{
  const {data,error}=await supabase.rpc('edu_assessment_submit',{p_course_id:courseId,p_revision:revision,p_nonce:nonce,p_answers:answers})
    .abortSignal(AbortSignal.timeout(15000));
  if(error){
    if(error.message==='assessment_retry_limit')throw new Error('Лимит: пять попыток за час. Попробуйте позже.');
    if(error.message==='assessment_changed')throw new Error('Тест обновился. Закройте курс и откройте его снова.');
    throw new Error('Сохранение не подтверждено. Ответы остались в форме. Повторите отправку.');
  }
  if(!data || !Number.isSafeInteger(data.score) || !Number.isSafeInteger(data.total))throw new Error('Сервер не подтвердил результат. Повторите отправку.');
  return data as LearningResult;
}

export async function fetchCertificates(courseId?:number){
  return supabase.rpc('edu_certificates',courseId===undefined?{}:{p_course_id:courseId})
    .abortSignal(AbortSignal.timeout(15000));
}
export async function getIssuedCertificate(courseId:number):Promise<LearningCertificate>{
  const {data,error}=await fetchCertificates(courseId);
  const record=Array.isArray(data)?data.find(x=>x.course_id===courseId && typeof x.certificate_id==='string'):undefined;
  if(error || !record)throw new Error('Для этого курса нет подтверждённого сертификата.');
  return record;
}
