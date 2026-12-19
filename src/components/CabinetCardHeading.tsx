import type { ReactNode } from 'react';
import './study.css';

export default function CabinetCardHeading({icon, children}:{icon:ReactNode;children:ReactNode}) {
  return <div className="study-showcase-heading"><span aria-hidden="true">{icon}</span><h2>{children}</h2></div>;
}