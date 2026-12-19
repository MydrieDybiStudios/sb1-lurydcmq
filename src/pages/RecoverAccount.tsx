import {useEffect,useState,type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {ArrowLeft,Lock} from 'lucide-react';
import {isConfigured,supabase} from '../lib/supabaseClient';
import './connected.css';
import './public-detail.css';

const codeMode=import.meta.env.VITE_RECOVERY_EMAIL_CODE==='true';
let recoverySession = false;
if (isConfigured) supabase.auth.onAuthStateChange((event, session) => {
  if(event==='PASSWORD_RECOVERY')recoverySession=Boolean(session);
  if(event==='SIGNED_OUT')recoverySession=false;
});
export default function RecoverAccount(){
  const [recovery,setRecovery]=useState(recoverySession);
  const [address,setAddress]=useState('');
  const [codeStage,expectCode]=useState(false);
  const [status,notify]=useState('');
  const [busy,wait]=useState(false);
  const [complete,finish]=useState(false);
  const [accountEmail,rememberAccount]=useState('');
  useEffect(()=>{
    if(!isConfigured)return;
    setRecovery(recoverySession);
    const {data}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==='PASSWORD_RECOVERY'&&session)setRecovery(true);
      if(event==='SIGNED_OUT')setRecovery(false);
      rememberAccount(session?.user.email??'');
    });
    return ()=>data.subscription.unsubscribe();
  },[]);
  async function send(email:string) {
    const publicSite=window.location.protocol==='https:';
    if(!codeMode&&!publicSite){
      notify('На локальной версии письма со ссылкой выключены. Для восстановления с любого устройства нужен код из письма.');
      return;
    }
    if(accountEmail&&accountEmail.toLowerCase()!==email.toLowerCase()){
      notify('Сначала выйдите из текущего аккаунта, чтобы восстановить доступ к другому.');return;
    }
    const {error}=await supabase.auth.resetPasswordForEmail(email,codeMode?undefined:{redirectTo:window.location.origin+'/recover'});
    if(error?.status===429){notify('Слишком много попыток. Попробуйте позже.');return;}
    if(error?.code==='email_address_not_authorized'||error?.code==='email_provider_disabled'||error?.code==='unexpected_failure'){
      notify('Сервис сейчас не может отправить письмо. Обратитесь к администратору.');return;
    }
    if(error)throw error;
    if(codeMode)expectCode(true);
    notify(codeMode?'Если аккаунт с таким адресом есть, на почту придёт код.':'Если аккаунт с таким адресом есть, на почту придёт ссылка.');
  }
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy||!isConfigured)return;
    const data=new FormData(event.currentTarget);
    wait(true);notify('');
    try{
      if(recovery){
        const password=String(data.get('password')||'');
        if(password!==data.get('confirmation')){notify('Пароли не совпадают.');return;}
        const {error}=await supabase.auth.updateUser({password});
        if(error)throw error;
        recoverySession=false;
        await supabase.auth.signOut({scope:'local'});
        finish(true);
      }else if(codeStage){
        const {data:verified,error}=await supabase.auth.verifyOtp({email:address,token:String(data.get('code')??'').trim(),type:'recovery'});
        if(error||!verified.session){notify('Код не подошёл или истёк. Проверьте письмо или запросите новый код.');return;}
        recoverySession=true;setRecovery(true);
      }else await send(address.trim());
    }catch{notify('Не удалось завершить действие. Попробуйте ещё раз или обратитесь к администратору.');}
    finally{wait(false);}
  }
  return <main className="connected recover-frame"><div className="recover-inner">
    <Link to="/" className="recover-back"><ArrowLeft size={18} aria-hidden="true"/> На главную</Link>
    <section className="recover-card">
      <div className="recover-lock"><Lock size={21} aria-hidden="true"/></div>
      <span className="recover-kicker">Учётная запись</span>
      <h1>{complete?'Пароль обновлён':recovery?'Новый пароль':codeStage?'Код из письма':'Восстановление доступа'}</h1>
      {!complete && <p className="recover-intro">{recovery?'Придумайте новый пароль из восьми или более символов.':codeStage?'Введите одноразовый код из письма на '+address+'.':codeMode?'Введите почту аккаунта, чтобы получить код.':'Введите почту аккаунта, чтобы получить ссылку.'}</p>}
      {complete?<p><Link className="underline" to="/">Войдите с новым паролем</Link>.</p>:
      <form onSubmit={submit} key={recovery?'password':codeStage?'code':'email'}>
        {recovery?<><label className="edu-field">Новый пароль<input name="password" type="password" minLength={8} autoComplete="new-password" required/></label>
        <label className="edu-field">Повторите пароль<input name="confirmation" type="password" minLength={8} autoComplete="new-password" required/></label></>:
        codeStage?<label className="edu-field">Код из письма<input name="code" type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required/></label>:
        <label className="edu-field">Почта аккаунта<input name="email" type="email" value={address} onChange={e=>setAddress(e.target.value)} maxLength={254} autoComplete="email" required/></label>}
        <button className="action" disabled={busy||!isConfigured}>{recovery?'Сохранить пароль':codeStage?'Проверить код':codeMode?'Отправить код':'Отправить ссылку'}</button>
        {!recovery&&codeStage&&<button type="button" className="subtle" disabled={busy} onClick={()=>{expectCode(false);notify('');}}>Изменить почту или запросить новый код</button>}
        <p role="status" className="note">{isConfigured?status:'Сервис входа не подключён.'}</p>
      </form>}</section>
  </div></main>;
}
