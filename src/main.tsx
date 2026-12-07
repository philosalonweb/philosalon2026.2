import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import { StudioProvider } from './context/StudioContext.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <StudioProvider>
      <App />
    </StudioProvider>
  </ErrorBoundary>
);
