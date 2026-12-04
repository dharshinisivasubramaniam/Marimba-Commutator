import { GAME_STATES } from './config.js';
import { LEVELS } from './levels.js';

/**
 * DOM UI controller synchronized with the centralized engine state machine.
 * Renders the 8-stage selector, updates HUD telemetry, and manages overlays.
 */
export class UIController {
  constructor(actions) {
    this.actions = actions;
    this._toastTimer = null;

    this.els = {
      app: document.getElementById('app'),
      hudAmphitheater: document.getElementById('hud-amphitheater'),
      hudLevelName: document.getElementById('hud-level-name'),
      hudFlowWrap: document.getElementById('hud-flow-bar-wrap'),
      hudFlowBar: document.getElementById('hud-flow-bar'),
      hudFlowValue: document.getElementById('hud-flow-value'),
      hudStabilityValue: document.getElementById('hud-stability-value'),
      hudStageValue: document.getElementById('hud-stage-value'),
      btnMute: document.getElementById('btn-mute'),
      btnMuteIcon: document.getElementById('btn-mute-icon'),
      btnRestartHud: document.getElementById('btn-restart-hud'),
      btnPause: document.getElementById('btn-pause'),
      stageToast: document.getElementById('stage-toast'),

      overlays: {
        [GAME_STATES.MENU]: document.getElementById('overlay-menu'),
        [GAME_STATES.PAUSED]: document.getElementById('overlay-paused'),
        [GAME_STATES.LEVEL_COMPLETE]: document.getElementById('overlay-complete'),
        [GAME_STATES.GAME_OVER]: document.getElementById('overlay-gameover'),
      },

      levelGrid: document.getElementById('level-grid'),
      menuSelectedSummary: document.getElementById('menu-selected-summary'),
      btnStartGame: document.getElementById('btn-start-game'),
      btnMenuAudio: document.getElementById('btn-menu-audio'),

      pausedStageLabel: document.getElementById('paused-stage-label'),
      btnResume: document.getElementById('btn-resume'),
      btnPausedRestart: document.getElementById('btn-paused-restart'),
      btnPausedMenu: document.getElementById('btn-paused-menu'),

      completeSummary: document.getElementById('complete-summary'),
      completeFlowStat: document.getElementById('complete-flow-stat'),
      completeStabilityStat: document.getElementById('complete-stability-stat'),
      btnNextLevel: document.getElementById('btn-next-level'),
      btnCompleteReplay: document.getElementById('btn-complete-replay'),
      btnCompleteMenu: document.getElementById('btn-complete-menu'),

      gameoverReason: document.getElementById('gameover-reason'),
      btnRetryLevel: document.getElementById('btn-retry-level'),
      btnGameoverMenu: document.getElementById('btn-gameover-menu'),

      statusDampenerDot: document.getElementById('status-dampener-dot'),
      statusDampenerText: document.getElementById('status-dampener-text'),
    };

    this._renderLevelCards(1, new Set());
    this._bindEvents();
  }

  _bindEvents() {
    this.els.btnStartGame.addEventListener('click', () => this.actions.onStartGame());
    this.els.btnMenuAudio.addEventListener('click', () => this.actions.onToggleMute());
    this.els.btnMute.addEventListener('click', () => this.actions.onToggleMute());
    this.els.btnRestartHud.addEventListener('click', () => this.actions.onRestart());
    this.els.btnPause.addEventListener('click', () => this.actions.onPauseToggle());

    this.els.btnResume.addEventListener('click', () => this.actions.onResume());
    this.els.btnPausedRestart.addEventListener('click', () => this.actions.onRestart());
    this.els.btnPausedMenu.addEventListener('click', () => this.actions.onReturnToMenu());

    this.els.btnNextLevel.addEventListener('click', () => this.actions.onNextLevel());
    this.els.btnCompleteReplay.addEventListener('click', () => this.actions.onRestart());
    this.els.btnCompleteMenu.addEventListener('click', () => this.actions.onReturnToMenu());

    this.els.btnRetryLevel.addEventListener('click', () => this.actions.onRestart());
    this.els.btnGameoverMenu.addEventListener('click', () => this.actions.onReturnToMenu());
  }

  _renderLevelCards(selectedId, completedIds) {
    this.els.levelGrid.innerHTML = '';

    for (const level of LEVELS) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'level-card';
      card.setAttribute('role', 'listitem');
      if (level.id === selectedId) card.classList.add('is-selected');
      if (completedIds.has(level.id)) card.classList.add('is-completed');

      const num = document.createElement('span');
      num.className = 'level-card__num';
      num.textContent = `Stage ${level.id} · ${level.difficulty}`;

      const name = document.createElement('span');
      name.className = 'level-card__name';
      name.textContent = level.name;

      const meta = document.createElement('span');
      meta.className = 'level-card__meta';
      meta.textContent = `${level.rotors.length} rotor${level.rotors.length > 1 ? 's' : ''} · ${level.rails.length} rails`;

      card.append(num, name, meta);
      card.addEventListener('click', () => {
        this.actions.onSelectLevel(level.id);
        this._highlightSelectedLevel(level.id, completedIds);
      });

      this.els.levelGrid.appendChild(card);
    }

    const active = LEVELS.find((l) => l.id === selectedId) || LEVELS[0];
    this.els.menuSelectedSummary.textContent = active.tuningNote;
  }

  _highlightSelectedLevel(selectedId, completedIds) {
    const cards = this.els.levelGrid.querySelectorAll('.level-card');
    cards.forEach((card, index) => {
      const id = index + 1;
      card.classList.toggle('is-selected', id === selectedId);
      if (completedIds) {
        card.classList.toggle('is-completed', completedIds.has(id));
      }
    });
    const active = LEVELS.find((l) => l.id === selectedId) || LEVELS[0];
    this.els.menuSelectedSummary.textContent = active.tuningNote;
  }

  syncState(snapshot) {
    const { state, selectedLevelId, completedLevelIds, level, flowPercent, stability, faultReason } = snapshot;

    this.els.app.dataset.gameState = state;

    // Toggle modal overlays strictly by centralized state
    for (const [overlayState, el] of Object.entries(this.els.overlays)) {
      if (!el) continue;
      el.hidden = overlayState !== state;
    }

    // Update contextual state details
    if (state === GAME_STATES.MENU) {
      this._renderLevelCards(selectedLevelId, completedLevelIds);
    } else if (state === GAME_STATES.PAUSED && level) {
      this.els.pausedStageLabel.textContent = `Stage ${level.id} — ${level.name}`;
    } else if (state === GAME_STATES.LEVEL_COMPLETE && level) {
      const isFinal = level.id >= LEVELS.length;
      this.els.completeSummary.textContent = isFinal
        ? 'All 8 amphitheater commutator networks stabilized!'
        : `${level.name} DC flow stabilized across all commutator rails.`;
      this.els.completeFlowStat.textContent = `${flowPercent}%`;
      this.els.completeStabilityStat.textContent = `${stability}%`;
      this.els.btnNextLevel.textContent = isFinal ? 'Replay Circuit (Stage 1)' : 'Next Amphitheater';
    } else if (state === GAME_STATES.GAME_OVER) {
      this.els.gameoverReason.textContent = faultReason || 'DC continuity was interrupted.';
    }

    // Enable/disable HUD play controls appropriately
    const isInStage = state === GAME_STATES.PLAYING || state === GAME_STATES.PAUSED;
    this.els.btnPause.disabled = !isInStage;
    this.els.btnRestartHud.disabled = !isInStage;
  }

  updateHud({ level, flowPercent, stability, anyRotorDampened, totalLevels }) {
    if (!level) return;
    this.els.hudAmphitheater.textContent = level.amphitheater;
    this.els.hudLevelName.textContent = level.name;

    this.els.hudFlowBar.style.width = `${flowPercent}%`;
    this.els.hudFlowWrap.setAttribute('aria-valuenow', String(flowPercent));
    this.els.hudFlowValue.textContent = `${flowPercent}%`;
    this.els.hudStabilityValue.textContent = `${stability}%`;
    this.els.hudStageValue.textContent = `${level.id} / ${totalLevels}`;

    this.els.statusDampenerDot.classList.toggle('is-active', Boolean(anyRotorDampened));
    this.els.statusDampenerText.textContent = anyRotorDampened
      ? 'Dampener Sweeping Rotor'
      : 'Dampeners Clear';
  }

  updateMuteState(muted) {
    this.els.btnMute.classList.toggle('is-muted', muted);
    this.els.btnMuteIcon.textContent = muted ? '✕' : '♪';
    this.els.btnMenuAudio.textContent = muted ? 'Sound: Off' : 'Sound: On';
  }

  showToast(message, isAlert = false) {
    if (!message) return;
    clearTimeout(this._toastTimer);
    this.els.stageToast.textContent = message;
    this.els.stageToast.classList.toggle('is-alert', Boolean(isAlert));
    this.els.stageToast.classList.add('is-visible');

    this._toastTimer = setTimeout(() => {
      this.els.stageToast.classList.remove('is-visible');
    }, 2100);
  }
}
