import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';

export function useNativeModal(isOpen: boolean) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const current = dialog.current;
    if (!isOpen || !current) return;
    const active = document.activeElement;
    const opener = active instanceof HTMLElement ? active : null;
    const oldOverflow = document.body.style.overflow;
    current.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      current.close();
      document.body.style.overflow = oldOverflow;
      if (opener?.isConnected && opener !== document.body) opener.focus({preventScroll:true});
    };
  }, [isOpen]);
  return dialog;
}

export function keepModalFocus(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== 'Tab' || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  const dialog = event.currentTarget;
  const items = [...dialog.querySelectorAll<HTMLElement>('a[href],button,input,textarea,select,iframe,[tabindex],summary')]
    .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert],[hidden]') &&
      getComputedStyle(el).visibility === 'visible' && el.getClientRects().length > 0);
  const first = items[0], last = items[items.length-1];
  const current = document.activeElement;
  if (!first || !last) {
    event.preventDefault();
    return;
  }
  if (event.shiftKey ? current === first || !items.includes(current as HTMLElement) : current === last || !items.includes(current as HTMLElement)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}
