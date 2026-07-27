import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GameApp } from './features/game/GameApp';
import './styles/game.css';
import './styles/grid-fix.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GameApp />
  </StrictMode>,
);
