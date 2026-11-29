import { createRoot } from 'react-dom/client';
import { Landing } from './landing';
import './typography.css';

const root = createRoot(document.getElementById('root')!);
const bridge = new URLSearchParams(location.search).get('bridge');
const consoleRoute = location.pathname.replace(/\/$/, '') === '/console';

if (consoleRoute || bridge === 'live' || bridge === 'demo') {
  document.title = 'GlassWall | Telemetry Console';
  void import('./console').then(({ Console }) => root.render(<Console />));
} else {
  root.render(<Landing />);
}
