import { AudioManager } from './audio.js';
import { GAME_STATES } from './config.js';
import { GameEngine } from './engine.js';
import { InputHandler } from './input.js';
import { Renderer } from './renderer.js';
import { UIController } from './ui.js';

/**
 * Application entry point wiring state, physics, rendering, input, audio, and UI.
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
    onResumeSavedSession: () => engine.resumeSavedSession(),
    onStartGame: () => engine.startLevel(),
    onStartTutorial: () => engine.startTutorial(),
    onAdvanceTutorial: () => engine.advanceTutorial(),
    onSkipTutorial: () => engine.skipTutorial(),
    onPauseToggle: () => engine.togglePause(),
    onResume: () => engine.resume(),
    onRestart: () => engine.restartLevel(),
    onNextLevel: () => engine.nextLevel(),
    onReturnToMenu: () => engine.returnToMenu(),
    onReducedMotionChange: (enabled) => engine.setReducedMotion(enabled),
    onShowHintsChange: (enabled) => engine.setShowHints(enabled),
    onGraphicsQualityChange: (quality) => engine.setGraphicsQuality(quality),
    onCycleRotorSpeed: () => engine.cycleRotorSpeed(),
    onResetPreferences: () => engine.resetUserPreferences(),
    onResetProgress: () => engine.resetProgress(),
    onViewportResize: () => renderer.resize(),
    onSetMuted: (muted) => {
      const next = audio.setMuted(muted);
      ui.updateMuteState(next);
    },
    onMusicVolumeChange: (vol) => {
      audio.unlock();
      audio.setMusicVolume(vol);
    },
    onSfxVolumeChange: (vol) => {
      audio.unlock();
      audio.setSfxVolume(vol);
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
    onTutorialUpdate: (tutorialState) => ui.updateTutorialBanner(tutorialState),
    onAnimate: (dt, reducedMotion) => ui.animateHowTo(dt, reducedMotion),
    onToast: (message, isAlert) => ui.showToast(message, isAlert),
  });

  const input = new InputHandler({
    canvas,
    toStageCoords: (x, y, rect) => renderer.toStageCoords(x, y, rect),
    isGameplayActive: () => engine.stateManager.state === GAME_STATES.PLAYING,
    onEscapeOverride: () => {
      if (ui.isConfirmOpen()) {
        ui.closeConfirm();
        return true;
      }
      return false;
    },
    onPauseToggle: () => engine.togglePause(),
    onRestart: () => engine.restartLevel(),
    onMuteToggle: () => {
      const muted = audio.toggleMute();
      ui.updateMuteState(muted);
    },
  });

  engine.attachInput(input);
  ui.syncAudioPrefs(audio.getPreferences());
  engine.start();

  window.addEventListener(
    'pagehide',
    () => {
      engine.destroy();
      ui.destroy();
    },
    { once: true }
  );
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
