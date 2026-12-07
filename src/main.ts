import '@fontsource/cinzel/600.css';
import '@fontsource/cinzel/700.css';
import '@fontsource/philosopher/400.css';
import '@fontsource/philosopher/700.css';
import './styles.css';

import { GameApp } from './sim/GameApp';
import { HUDController } from './ui/HUDController';
import { InputController } from './ui/InputController';

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root') as HTMLElement | null;
  if (!canvas || !hudRoot) {
    throw new Error('Required DOM containers missing');
  }

  let hud: HUDController;
  const app = new GameApp(canvas, (snap) => {
    hud.update(snap);
  });
  hud = new HUDController(app, hudRoot);
  const input = new InputController(app, canvas);

  const handleResize = () => {
    app.resize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', handleResize);
  const appRoot = document.getElementById('app');
  let resizeObserver: ResizeObserver | null = null;
  if (appRoot && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => handleResize());
    resizeObserver.observe(appRoot);
  }
  handleResize();

  // Expose debug handle solely for deterministic browser inspection if needed
  (window as unknown as { __FIRELIT_APP__?: GameApp }).__FIRELIT_APP__ = app;

  app.start();

  window.addEventListener('beforeunload', () => {
    resizeObserver?.disconnect();
    input.dispose();
    app.dispose();
  });
}

bootstrap();
