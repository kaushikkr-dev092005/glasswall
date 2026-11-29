import { createRoot } from 'react-dom/client';
import { PanelRightOpen, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import './theme.css';

function Popup() {
  const [message, setMessage] = useState('');
  const [windowId, setWindowId] = useState<number>();
  useEffect(() => {
    void chrome.windows.getCurrent().then((current) => setWindowId(current.id), () => setMessage('The browser window could not be identified.'));
  }, []);
  return <main className="popup">
    <div className="panel-brand"><span className="mark"><ShieldCheck size={20} /></span><strong>GlassWall</strong></div>
    <h1>Analyze privately</h1>
    <p>Review what Gemini may receive before any cloud analysis.</p>
    <button className="primary" disabled={windowId === undefined} onClick={() => {
      if (windowId !== undefined) void chrome.sidePanel.open({ windowId })
        .then(() => window.close(), () => setMessage('Reopen GlassWall from the toolbar to open the side panel.'));
    }}><PanelRightOpen size={17} /> Open side panel</button>
    {message && <p role="alert">{message}</p>}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Popup />);
