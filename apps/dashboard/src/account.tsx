import { useRef, useState } from 'react';
import { FirebaseError } from 'firebase/app';
import { getIdToken, reload, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { Cloud, KeyRound, ShieldCheck, Trash2 } from 'lucide-react';
import { cloudConfigured, deleteEvents, firebase, retentionChoices, retentionDays, setRetention, verifiedUser } from './firebase';
import { clearDemo } from './data';

const recoverySent = 'If this email has a GlassWall account, Firebase will send a link to set its password.';

function authMessage(error: unknown, fallback: string) {
  const code = error instanceof FirebaseError ? error.code : '';
  switch (code) {
    case 'auth/network-request-failed': return 'The browser couldn’t reach Firebase. Check your connection and try again.';
    case 'auth/too-many-requests': return 'Firebase temporarily limited requests. Wait a few minutes and try again.';
    case 'auth/invalid-email': return 'Enter a valid email address.';
    default: return fallback;
  }
}

function signInMessage(error: unknown) {
  const code = error instanceof FirebaseError ? error.code : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/user-disabled':
    case 'auth/wrong-password':
      return 'That email and password couldn’t sign in. Use the email you were invited with and your GlassWall password. If you have an invite, try Forgot password.';
    default:
      return authMessage(error, 'Sign-in is unavailable. Try again or contact your GlassWall project administrator.');
  }
}

export function AccountSettings({ user, changed }: { user: User | null; changed: (user: User | null) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [retention, setDays] = useState(retentionDays);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const auth = firebase?.auth;
  const returnToAccount = { url: new URL('/console?account=1', window.location.origin).href };

  async function attempt(task: () => Promise<unknown>, success: string, failure: string | ((error: unknown) => string)) {
    setBusy(true);
    setMessage('');
    try { await task(); setMessage(success); }
    catch (error) { setMessage(typeof failure === 'function' ? failure(error) : failure); }
    finally { setBusy(false); }
  }

  function recoverPassword() {
    if (!auth || !emailInput.current?.reportValidity()) return;
    void attempt(() => sendPasswordResetEmail(auth, email.trim(), returnToAccount), recoverySent, (error) => {
      if (error instanceof FirebaseError && ['auth/user-not-found', 'auth/user-disabled'].includes(error.code)) return recoverySent;
      return authMessage(error, 'Firebase couldn’t send a password link. Try again or contact your GlassWall project administrator.');
    });
  }

  return <div className="settings-grid">
    <section className="surface settings-card">
      <div className="section-heading"><div><h2><KeyRound size={18} /> Firebase account</h2><p>The extension uses the verified account signed in on this origin.</p></div></div>
      {!auth ? <p className="muted">Deploy this dashboard to the configured HTTPS origin with Firebase web and reCAPTCHA Enterprise settings to enable sign-in.</p> : user ? <>
        <div className="account-row"><strong>{user.email}</strong><span className={verifiedUser(user) ? 'status passed' : 'status blocked'}>{user.emailVerified ? 'Verified' : 'Verification required'}</span></div>
        {!user.emailVerified && <div className="button-group">
          <button className="button" disabled={busy} onClick={() => void attempt(() => sendEmailVerification(user, returnToAccount), 'Verification email sent.', 'Could not send the verification email.')}>Send verification email</button>
          <button className="button" disabled={busy} onClick={() => void attempt(async () => { await reload(user); await getIdToken(user, true); changed(auth.currentUser); }, 'Account status refreshed.', 'Could not refresh the account.')}>Refresh verification</button>
        </div>}
        <button className="button" disabled={busy} onClick={() => void attempt(() => signOut(auth), 'Signed out.', 'Could not sign out.')}>Sign out</button>
      </> : <form onSubmit={(event) => {
        event.preventDefault();
        void attempt(async () => { await signInWithEmailAndPassword(auth, email.trim(), password); setPassword(''); }, 'Signed in.', signInMessage);
      }}>
        <p className="muted">Access is by invitation. Use the email and password for your GlassWall account.</p>
        <label className="field">Email<input ref={emailInput} value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} type="email" required /></label>
        <label className="field">Password<input value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" type="password" required /></label>
        <div className="button-group">
          <button className="button primary" disabled={busy} type="submit">Sign in</button>
          <button className="button" disabled={busy} type="button" onClick={recoverPassword}>Forgot password?</button>
        </div>
      </form>}
      <p role="status" className="muted">{message}</p>
    </section>
    <section className="surface settings-card">
      <div className="section-heading"><div><h2><Cloud size={18} /> Connection</h2><p>Live services are configured for a trusted HTTPS origin.</p></div></div>
      <dl className="config-list">
        <div><dt>Firebase web app</dt><dd>{firebase ? 'Configured' : 'Setup required'}</dd></div>
        <div><dt>Firebase App Check</dt><dd>{firebase ? 'reCAPTCHA Enterprise configured' : 'Setup required'}</dd></div>
        <div><dt>Gemini cloud model</dt><dd>{cloudConfigured ? 'Configured' : 'Setup required'}</dd></div>
        <div><dt>Gemini Nano</dt><dd>Check status in the extension</dd></div>
      </dl>
    </section>
    <section className="surface settings-card">
      <div className="section-heading"><div><h2><ShieldCheck size={18} /> Privacy controls</h2><p>Control which events leave the extension and how long telemetry is retained.</p></div></div>
      <label className="field">Retention for new live events<select value={retention} onChange={(event) => {
        const value = Number(event.target.value);
        setRetention(value);
        setDays(value);
      }}>{retentionChoices.map((days) => <option key={days} value={days}>{days} {days === 1 ? 'day' : 'days'}</option>)}</select></label>
      <p className="muted">Review each cloud payload and opt in to telemetry from the extension. Firestore TTL removes expired live records after it is enabled by the project owner.</p>
    </section>
    <section className="surface settings-card">
      <div className="section-heading"><div><h2><Trash2 size={18} /> Delete telemetry</h2><p>Clearing telemetry removes dashboard metadata for the selected dataset.</p></div></div>
      <div className="button-group">
        <button className="button" onClick={() => { clearDemo(); setMessage('Demo event history cleared.'); }}>Clear demo events</button>
        {verifiedUser(user) && <button className="button danger" disabled={busy} onClick={() => setConfirm(true)}>Delete live history</button>}
      </div>
      {confirm && verifiedUser(user) && <div className="button-group"><button className="button danger" disabled={busy} onClick={() => {
        setConfirm(false);
        void attempt(() => deleteEvents(user), 'Live history deleted.', 'Could not delete all live records. Retry to remove remaining records.');
      }}>Confirm live deletion</button><button className="button" onClick={() => setConfirm(false)}>Cancel</button></div>}
    </section>
  </div>;
}
