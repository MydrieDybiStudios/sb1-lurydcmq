import { supabase } from './supabaseClient';
import { enabled, unavailable } from './connected';

export type Criterion = { title: string; max: number };
export type Season = { id: string; title: string; description: string; opens_at: string; closes_at: string; rubric: Criterion[]; state: string };
export type GalleryProject = { project_id: string; title: string; summary: string; earned: number; maximum: number; author_handle?: string | null; published?: boolean };
export type Material = { id: string; name: string; file_name?: string; path?: string };
export type OwnedProject = { project_id: string; title: string; materials?: Material[] };
export type Submission = { id: string; project_id: string; title?: string; project_title?: string; summary: string; goal?: string; contact_url?: string|null; publication_consent?: boolean; state: string; comment?: string; place?:number|null; score?: number; total?: number; earned?: number|null; revision: number; scores?: number[]|null; assignment_state?: 'waiting'|'assigned'|'historical'; assigned_to_me?: boolean; can_review?: boolean; materials?: Material[] };
export type Result = { submission_id?: string; project_id?: string; title?: string; project_title?: string; score?: number; total?: number; rank?: number; place?: number; placement?: number; earned?: number; maximum?: number; hidden?: boolean };
export type Juror = { handle: string; active: boolean; assigned_count: number };
export type SeasonDetail = { can_judge?:boolean; jury?:Juror[]; season: Season; my_submissions: Submission[]; review_queue: Submission[]; results: Result[]; projects?: OwnedProject[]; can_manage?: boolean };

export class CompetitionError extends Error {
  constructor(public kind: 'offline'|'auth'|'failed', message: string) { super(message); }
}

export async function competition<T>(operation: string, payload: Record<string, unknown> = {}): Promise<T> {
  if (!enabled) throw new CompetitionError('offline', unavailable);
  const author=operation==='author_edit'||operation==='author_withdraw';
  const {data, error} = await supabase.rpc(author?'edu_contest_author_change':'edu_competition', {operation:author?operation.slice(7):operation, payload}).abortSignal(AbortSignal.timeout(15000));
  if (author&&error?.code==='40001') throw new CompetitionError('failed','Заявку уже рассмотрели или изменили. Обновите страницу.');
  if (error?.code === 'PGRST202') throw new CompetitionError('offline','Конкурсный модуль ещё не подключён к серверу.');
  if (error?.code === '42501' || error?.code === 'PGRST301') throw new CompetitionError('auth','Доступ к действию не подтверждён. Проверьте вход и права.');
  if (error) throw new CompetitionError('failed','Сервер не принял запрос. Проверьте статус, сроки и заполненные поля, затем повторите.');
  if (data && typeof data === 'object' && typeof data.failure === 'string') throw new CompetitionError('failed','Сервер не принял запрос. Проверьте статус, сроки и заполненные поля, затем повторите.');
  return data as T;
}

export function validContestId(value: string | null): value is string {
  return Boolean(value && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value));
}
export function contestDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('ru-RU', {
    dateStyle: 'medium', timeStyle: 'short',
  }).format(date) : 'Дата не указана';
}
export function seasonBadge(season: Season, now = Date.now()) {
  if (season.state === 'published') return 'Итоги опубликованы';
  if (now < Date.parse(season.opens_at)) return 'Скоро';
  if (now < Date.parse(season.closes_at)) return 'Приём работ';
  return 'На оценке';
}
export const submissionLabel: Record<string, string> = {
  submitted:'На рассмотрении', scored:'Оценено', score:'Оценено', revision:'На доработке', rejected:'Не принято', reject:'Не принято',
};
