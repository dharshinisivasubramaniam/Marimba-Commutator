import { AudioManager } from './audio.js';
import { GameEngine } from './engine.js';
import { InputHandler } from './input.js';
import { Renderer } from './renderer.js';
import { UIController } from './ui.js';

/**
 * Application entry point wiring all game modules together.
 */
function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  const stageFrame = document.getElementById('stage-frame');
  if (!canvas || !stageFrame) return;

  const audio = new AudioManager();
  const renderer = new Renderer(canvas, stageFrame);

  let engine = null;

  const ui = new UIController({
    onSelectLevel: (levelId) => engine.selectLevel(levelId),
    onStartGame: () => engine.startLevel(),
    onPauseToggle: () => engine.togglePause(),
    onResume: () => engine.resume(),
    onRestart: () => engine.restartLevel(),
    onNextLevel: () => engine.nextLevel(),
    onReturnToMenu: () => engine.returnToMenu(),
    onReducedMotionChange: (enabled) => engine.setReducedMotion(enabled),
    onSetMuted: (muted) => {
      const next = audio.setMuted(muted);
      ui.updateMuteState(next);
    },
    onToggleMute: () => {
      const muted = audio.toggleMute();
      ui.updateMuteState(muted);
    },
  });

  engine = new GameEngine({
    renderer,
    audio,
    onStateChange: (snapshot) => ui.syncState(snapshot),
    onHudUpdate: (hudData) => ui.updateHud(hudData),
    onToast: (message, isAlert) => ui.showToast(message, isAlert),
  });

  new InputHandler({
    canvas,
    toStageCoords: (x, y) => renderer.toStageCoords(x, y),
    onStageTap: (pt) => engine.handleStageTap(pt),
    onStageHover: (pt) => engine.handleStageHover(pt),
    onPauseToggle: () => engine.togglePause(),
    onRestart: () => engine.restartLevel(),
    onMuteToggle: () => {
      const muted = audio.toggleMute();
      ui.updateMuteState(muted);
    },
  });

  ui.updateMuteState(audio.isMuted());
  engine.start();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
