import { useId, type ReactNode } from 'react';
import './landing.css';
import './section-intro.css';

type FieldCopyProps = {
  id?: string;
  focusable?: boolean;
  label?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
};

/** Shared by the landing hero and chapter heads. Keep the original landing markup. */
export function FieldCopy({id,focusable,label,title,description,children}:FieldCopyProps) {
  return <div className="field-copy">
    {label && <p className="kicker">{label}</p>}
    <h1 id={id} tabIndex={focusable ? -1 : undefined}>{title}</h1>
    {description && <p className="field-sub">{description}</p>}
    {children && <div className="field-actions">{children}</div>}
  </div>;
}

export default function SectionIntro({photo,wide=false,...copy}:FieldCopyProps & {photo?:string;wide?:boolean}) {
  const uid = useId();
  const id = copy.id ?? uid;
  return <section className={'academy field section-intro'+(photo?' has-scene':'')+(wide?' edu-full-band':'')} aria-labelledby={id}>
    {photo && <picture><img src={photo} alt="" loading="eager" width={1600} height={760}/></picture>}
    <FieldCopy {...copy} id={id}/>
  </section>;
}
