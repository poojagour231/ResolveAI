import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import {ToastProvider} from './components/ui/Primitives.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary fallbackTitle="ResolveAI encountered a rendering error">
    <ToastProvider>
      <App />
    </ToastProvider>
  </ErrorBoundary>
);
