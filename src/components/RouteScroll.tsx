import { useEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

export default function RouteScroll() {
  const { pathname, hash } = useLocation();
  const navigation = useNavigationType();
  useEffect(() => {
    if (navigation === 'POP') return;
    if (!hash) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    let id = hash.slice(1);
    try { id = decodeURIComponent(id); } catch { /* Keep the literal hash. */ }
    const reveal = () => {
      const target = document.getElementById(id);
      if (target) {
        target.scrollIntoView({block: 'start', behavior: 'instant'});
        observer.disconnect();
      }
    };
    const observer = new MutationObserver(reveal);
    observer.observe(document.getElementById('root') ?? document.body, {childList: true, subtree: true});
    const frame = requestAnimationFrame(reveal);
    const timeout = setTimeout(() => observer.disconnect(), 3000);
    return () => { cancelAnimationFrame(frame); clearTimeout(timeout); observer.disconnect(); };
  }, [pathname, hash, navigation]);
  return null;
}
