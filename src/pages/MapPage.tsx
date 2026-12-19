import FieldMap from '../components/FieldMap';
import { oilFieldsData } from '../types/field';
import { ArrowDown, ArrowLeft, Landmark, MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useNavigationOrigin } from '../lib/navigationOrigin';
import './atlas.css';

export default function MapPage() {
  const origin = useNavigationOrigin();
  const museums = oilFieldsData.filter(field => field.production.annual === 0).length;
  return (
    <main className="edu-atlas">
      <div className="atlas-mast edu-full-band">
        <div className="atlas-width">
          <Link className="atlas-back" to={origin === 'cabinet' ? '/cabinet' : '/'}><ArrowLeft size={17} aria-hidden="true" /> {origin === 'cabinet' ? 'В кабинет' : 'На главную'}</Link>
          <p className="atlas-kicker">Интерактивный атлас</p>
          <h1>Месторождения Югры</h1>
          <p className="atlas-lede">Где добывают нефть, как открывали месторождения и в каких музеях можно узнать их историю.</p>
          <a className="atlas-cta" href="#atlas-objects">Открыть карту <ArrowDown size={17} aria-hidden="true"/></a>
        </div>
      </div>
      <section className="atlas-width atlas-content" id="atlas-objects" aria-labelledby="atlas-title">
        <div className="atlas-caption">
          <div><p className="atlas-kicker">Карта региона</p><h2 id="atlas-title">От Самотлора до музея нефти</h2></div>
          <div className="atlas-legend" aria-label="Условные обозначения">
            <span><MapPin size={17} aria-hidden="true"/> Месторождения · {oilFieldsData.length - museums}</span>
            {museums > 0 && <span><Landmark size={17} aria-hidden="true"/> Музеи · {museums}</span>}
          </div>
        </div>
        <FieldMap fields={oilFieldsData} />
      </section>
    </main>
  );
}
