import type { Event } from '../types/event';

export function eventRegistrationState(event: Event, now = Date.now()) {
  return {
    full: event.max_participants != null && (event.current_participants ?? 0) >= event.max_participants,
    closed: event.status !== 'scheduled' || !event.start_time || Date.parse(event.start_time) <= now ||
      (event.registration_deadline != null && Date.parse(event.registration_deadline) <= now),
  };
}

export function eventRegistrationMessage(error: unknown, register: boolean) {
  const value = typeof error === 'object' && error !== null ? error as { code?: string; message?: string } : {};
  if (value.code === '42501' || value.message === 'event_registration_denied') return 'Запись доступна только вошедшим участникам с активным аккаунтом.';
  if (value.message === 'event_full') return 'Свободных мест больше нет.';
  if (value.message === 'event_registration_closed') return 'Запись на это мероприятие уже закрыта.';
  if (value.message === 'event_not_found') return 'Мероприятие не найдено или удалено.';
  if (value.code === 'PGRST202') return 'Запись временно недоступна. Попробуйте позже.';
  return register ? 'Не удалось записаться. Попробуйте ещё раз.' : 'Не удалось отменить запись. Попробуйте ещё раз.';
}

