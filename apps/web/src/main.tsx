import './styles.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import { SessionProvider } from './session/SessionProvider';
import { installTestBridge } from './test-bridge';
import { applyThemeTokens, themeTokens } from './theme';

applyThemeTokens(themeTokens);

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Не найден элемент #root');

createRoot(rootElement).render(
  <StrictMode>
    <SessionProvider>
      <App />
    </SessionProvider>
  </StrictMode>,
);

installTestBridge();
