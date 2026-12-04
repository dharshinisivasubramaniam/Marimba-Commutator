import { GAME_STATES, GRAPHICS_QUALITIES } from './config.js';
import { LEVELS } from './levels.js';
import { HowToPlayShowcase } from './tutorial.js';

const MENU_VIEWS = Object.freeze({
  HOME: 'home',
  LEVELS: 'levels',
  SETTINGS: 'settings',
  HOWTO: 'howto',
});

/**
 * Formats seconds as MM:SS for the HUD timer.
 */
function formatTimer(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * DOM UI controller synchronized with the centralized engine state machine.
 * Handles Main Menu views (Home, Level Select, Settings, How to Play),
 * 6-metric HUD telemetry, and responsive overlays.
 */
export class UIController {
  constructor(actions) {
    this.actions = actions;
    this._toastTimer = null;
    this._scoreAnimFrame = null;
    this._scorePulseTimer = null;
    this._comboPulseTimer = null;
    this._displayedScore = 0;
    this._targetScore = 0;
    this._lastCombo = 0;
    this._abortController = new AbortController();
    this._pendingConfirm = null;
    this._hasRunProgress = false;
    this.menuView = MENU_VIEWS.HOME;
    this.preferences = {
      reducedMotion: false,
      showHints: true,
      graphicsQuality: 'high',
    };

    this.els = {
      app: document.getElementById('app'),
      hudAmphitheater: document.getElementById('hud-amphitheater'),
      hudLevelName: document.getElementById('hud-level-name'),
      hudScorePill: document.getElementById('hud-score-pill'),
      hudScoreValue: document.getElementById('hud-score-value'),
      hudComboBadge: document.getElementById('hud-combo-badge'),
      hudLevelValue: document.getElementById('hud-level-value'),
      hudFlowPill: document.getElementById('hud-flow-pill'),
      hudFlowWrap: document.getElementById('hud-flow-bar-wrap'),
      hudFlowBar: document.getElementById('hud-flow-bar'),
      hudFlowValue: document.getElementById('hud-flow-value'),
      btnRotorSpeed: document.getElementById('btn-rotor-speed'),
      hudRotorSpeedValue: document.getElementById('hud-rotor-speed-value'),
      hudLivesPill: document.getElementById('hud-lives-pill'),
      hudLivesPips: document.getElementById('hud-lives-pips'),
      hudTimerValue: document.getElementById('hud-timer-value'),
      hudStabilityBadge: document.getElementById('hud-stability-badge'),

      btnMute: document.getElementById('btn-mute'),
      btnMuteIcon: document.getElementById('btn-mute-icon'),
      btnMuteLabel: document.getElementById('btn-mute-label'),
      btnFullscreen: document.getElementById('btn-fullscreen'),
      btnFullscreenIcon: document.getElementById('btn-fullscreen-icon'),
      btnFullscreenLabel: document.getElementById('btn-fullscreen-label'),
      btnRestartHud: document.getElementById('btn-restart-hud'),
      btnPause: document.getElementById('btn-pause'),
      stageToast: document.getElementById('stage-toast'),

      overlays: {
        [GAME_STATES.MENU]: document.getElementById('overlay-menu'),
        [GAME_STATES.PAUSED]: document.getElementById('overlay-paused'),
        [GAME_STATES.LEVEL_COMPLETE]: document.getElementById('overlay-complete'),
        [GAME_STATES.GAME_OVER]: document.getElementById('overlay-gameover'),
      },

      menuPanel: document.getElementById('menu-panel'),
      menuViews: {
        [MENU_VIEWS.HOME]: document.getElementById('menu-view-home'),
        [MENU_VIEWS.LEVELS]: document.getElementById('menu-view-levels'),
        [MENU_VIEWS.SETTINGS]: document.getElementById('menu-view-settings'),
        [MENU_VIEWS.HOWTO]: document.getElementById('menu-view-howto'),
      },

      btnMenuResume: document.getElementById('btn-menu-resume'),
      menuResumeStageLabel: document.getElementById('menu-resume-stage-label'),
      btnMenuPlay: document.getElementById('btn-menu-play'),
      menuPlayStageName: document.getElementById('menu-play-stage-name'),
      statCareerScore: document.getElementById('stat-career-score'),
      statCareerCombo: document.getElementById('stat-career-combo'),
      statCareerSwitches: document.getElementById('stat-career-switches'),
      statCareerClutch: document.getElementById('stat-career-clutch'),
      btnMenuLevels: document.getElementById('btn-menu-levels'),
      btnMenuTutorial: document.getElementById('btn-menu-tutorial'),
      btnMenuSettings: document.getElementById('btn-menu-settings'),
      btnMenuHowto: document.getElementById('btn-menu-howto'),

      menuSelectedSummary: document.getElementById('menu-selected-summary'),
      btnLevelsBack: document.getElementById('btn-levels-back'),
      levelGrid: document.getElementById('level-grid'),
      levelPreviewNote: document.getElementById('level-preview-note'),
      btnLevelsLaunch: document.getElementById('btn-levels-launch'),

      btnSettingsBack: document.getElementById('btn-settings-back'),
      btnSettingSound: document.getElementById('btn-setting-sound'),
      inputMusicVolume: document.getElementById('input-music-volume'),
      valMusicVolume: document.getElementById('val-music-volume'),
      inputSfxVolume: document.getElementById('input-sfx-volume'),
      valSfxVolume: document.getElementById('val-sfx-volume'),
      btnSettingQuality: document.getElementById('btn-setting-quality'),
      btnSettingFullscreen: document.getElementById('btn-setting-fullscreen'),
      btnSettingMotion: document.getElementById('btn-setting-motion'),
      btnSettingRotorSpeed: document.getElementById('btn-setting-rotor-speed'),
      btnSettingHints: document.getElementById('btn-setting-hints'),
      btnSettingsReset: document.getElementById('btn-settings-reset'),
      btnSettingsResetProgress: document.getElementById('btn-settings-reset-progress'),
      btnSettingsDone: document.getElementById('btn-settings-done'),

      btnHowtoBack: document.getElementById('btn-howto-back'),
      btnHowtoTutorial: document.getElementById('btn-howto-tutorial'),
      btnHowtoPlay: document.getElementById('btn-howto-play'),
      howtoTabs: document.getElementById('howto-tabs'),
      howtoDemoCanvas: document.getElementById('howto-demo-canvas'),
      howtoDemoCaption: document.getElementById('howto-demo-caption'),
      howtoTopicSummary: document.getElementById('howto-topic-summary'),

      tutorialBanner: document.getElementById('tutorial-banner'),
      tutorialStepBadge: document.getElementById('tutorial-step-badge'),
      tutorialStepTitle: document.getElementById('tutorial-step-title'),
      tutorialStepBody: document.getElementById('tutorial-step-body'),
      tutorialStepHint: document.getElementById('tutorial-step-hint'),
      btnTutorialSkip: document.getElementById('btn-tutorial-skip'),
      btnTutorialNext: document.getElementById('btn-tutorial-next'),

      pausedStageLabel: document.getElementById('paused-stage-label'),
      btnResume: document.getElementById('btn-resume'),
      btnPausedRestart: document.getElementById('btn-paused-restart'),
      btnPausedMenu: document.getElementById('btn-paused-menu'),

      completePanel: document.getElementById('complete-panel'),
      completeBadge: document.getElementById('complete-badge'),
      completeTitle: document.getElementById('complete-title'),
      completeSummary: document.getElementById('complete-summary'),
      completeUnlockNote: document.getElementById('complete-unlock-note'),
      completeScoreStat: document.getElementById('complete-score-stat'),
      completeTimeStat: document.getElementById('complete-time-stat'),
      completeComboStat: document.getElementById('complete-combo-stat'),
      completeStabilityStat: document.getElementById('complete-stability-stat'),
      btnNextLevel: document.getElementById('btn-next-level'),
      btnCompleteReplay: document.getElementById('btn-complete-replay'),
      btnCompleteMenu: document.getElementById('btn-complete-menu'),

      gameoverReason: document.getElementById('gameover-reason'),
      gameoverScoreStat: document.getElementById('gameover-score-stat'),
      gameoverSyncStat: document.getElementById('gameover-sync-stat'),
      gameoverComboStat: document.getElementById('gameover-combo-stat'),
      gameoverTimeStat: document.getElementById('gameover-time-stat'),
      btnRetryLevel: document.getElementById('btn-retry-level'),
      btnGameoverMenu: document.getElementById('btn-gameover-menu'),

      overlayConfirm: document.getElementById('overlay-confirm'),
      confirmBadge: document.getElementById('confirm-badge'),
      confirmTitle: document.getElementById('confirm-title'),
      confirmMessage: document.getElementById('confirm-message'),
      btnConfirmCancel: document.getElementById('btn-confirm-cancel'),
      btnConfirmAccept: document.getElementById('btn-confirm-accept'),

      controlBar: document.getElementById('control-bar'),
      statusDampenerDot: document.getElementById('status-dampener-dot'),
      statusDampenerText: document.getElementById('status-dampener-text'),
    };

    this.howtoShowcase = new HowToPlayShowcase(
      this.els.howtoDemoCanvas,
      this.els.howtoDemoCaption,
      this.els.howtoTopicSummary
    );

    this._renderLevelCards(1, 1, new Set(), {});
    this._bindEvents();
    this.setMenuView(MENU_VIEWS.HOME);
  }

  _bindEvents() {
    const opts = { signal: this._abortController.signal };

    // Main Menu navigation
    this.els.btnMenuResume?.addEventListener('click', () => this.actions.onResumeSavedSession?.(), opts);
    this.els.btnMenuPlay.addEventListener('click', () => this.actions.onStartGame(), opts);
    this.els.btnMenuLevels.addEventListener('click', () => this.setMenuView(MENU_VIEWS.LEVELS), opts);
    this.els.btnMenuTutorial.addEventListener('click', () => this.actions.onStartTutorial?.(), opts);
    this.els.btnMenuSettings.addEventListener('click', () => this.setMenuView(MENU_VIEWS.SETTINGS), opts);
    this.els.btnMenuHowto.addEventListener('click', () => {
      this.setMenuView(MENU_VIEWS.HOWTO);
      this.howtoShowcase?.updateAndRender(0, this.preferences.reducedMotion);
    }, opts);

    // Level Select
    this.els.btnLevelsBack.addEventListener('click', () => this.setMenuView(MENU_VIEWS.HOME), opts);
    this.els.btnLevelsLaunch.addEventListener('click', () => this.actions.onStartGame(), opts);

    // Settings
    this.els.btnSettingsBack.addEventListener('click', () => this.setMenuView(MENU_VIEWS.HOME), opts);
    this.els.btnSettingsDone.addEventListener('click', () => this.setMenuView(MENU_VIEWS.HOME), opts);
    this.els.btnSettingSound.addEventListener('click', () => this.actions.onToggleMute(), opts);
    this.els.inputMusicVolume.addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      this.els.valMusicVolume.textContent = `${pct}%`;
      this.actions.onMusicVolumeChange?.(pct / 100);
    }, opts);
    this.els.inputSfxVolume.addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      this.els.valSfxVolume.textContent = `${pct}%`;
      this.actions.onSfxVolumeChange?.(pct / 100);
    }, opts);
    this.els.btnSettingQuality?.addEventListener('click', () => {
      const idx = GRAPHICS_QUALITIES.indexOf(this.preferences.graphicsQuality);
      const next = GRAPHICS_QUALITIES[(idx + 1) % GRAPHICS_QUALITIES.length];
      this.preferences.graphicsQuality = next;
      this._syncQualityButton(next);
      this.actions.onGraphicsQualityChange?.(next);
      this.showToast(`Graphics quality: ${next.toUpperCase()}`);
    }, opts);
    this.els.btnSettingFullscreen?.addEventListener('click', () => this.toggleFullscreen(), opts);
    this.els.btnSettingMotion.addEventListener('click', () => {
      this.preferences.reducedMotion = !this.preferences.reducedMotion;
      this.els.app.classList.toggle('is-reduced-motion', this.preferences.reducedMotion);
      this._syncToggleButton(this.els.btnSettingMotion, this.preferences.reducedMotion);
      this.actions.onReducedMotionChange?.(this.preferences.reducedMotion);
      this.showToast(
        this.preferences.reducedMotion ? 'Reduced motion enabled' : 'Standard motion enabled'
      );
    }, opts);
    this.els.btnSettingRotorSpeed.addEventListener('click', () => {
      const next = this.actions.onCycleRotorSpeed?.();
      if (next !== undefined) {
        this.els.btnSettingRotorSpeed.textContent = `${next.toFixed(2).replace(/\.00$/, '.0')}×`;
      }
    }, opts);
    this.els.btnSettingHints.addEventListener('click', () => {
      this.preferences.showHints = !this.preferences.showHints;
      this.els.controlBar.classList.toggle('is-hidden-hints', !this.preferences.showHints);
      this._syncToggleButton(this.els.btnSettingHints, this.preferences.showHints);
      this.actions.onShowHintsChange?.(this.preferences.showHints);
      this.showToast(
        this.preferences.showHints ? 'Control hints visible' : 'Control hints dimmed'
      );
    }, opts);
    this.els.btnSettingsReset.addEventListener('click', () => {
      this.openConfirm({
        badge: 'Reset Preferences',
        title: 'Restore Default Settings?',
        message:
          'Reset ambience & SFX volumes, graphics quality, rotor speed, reduced motion, and control hints to defaults?',
        confirmLabel: 'Restore Defaults',
        onConfirm: () => {
          const resetPrefs = this.actions.onResetPreferences?.() || {
            reducedMotion: false,
            showHints: true,
            rotorSpeedMultiplier: 1.0,
            graphicsQuality: 'high',
          };
          this.syncUserPrefs(resetPrefs);
          this.actions.onMusicVolumeChange?.(0.65);
          this.actions.onSfxVolumeChange?.(0.85);
          this.syncAudioPrefs({ muted: false, musicVolume: 0.65, sfxVolume: 0.85 });
          this.actions.onSetMuted?.(false);
          this.showToast('Preferences reset to defaults');
        },
      });
    }, opts);
    this.els.btnSettingsResetProgress.addEventListener('click', () => {
      this.openConfirm({
        badge: 'Permanent Reset',
        title: 'Reset All Progress?',
        message:
          'Erase all unlocked stages, best scores, best completion times, and tutorial status from browser storage?',
        confirmLabel: 'Reset Progress',
        onConfirm: () => {
          this.actions.onResetProgress?.();
        },
      });
    }, opts);

    // How to Play & Tutorial
    this.els.btnHowtoBack.addEventListener('click', () => this.setMenuView(MENU_VIEWS.HOME), opts);
    this.els.btnHowtoTutorial.addEventListener('click', () => this.actions.onStartTutorial?.(), opts);
    this.els.btnHowtoPlay.addEventListener('click', () => this.actions.onStartGame(), opts);
    this.els.howtoTabs?.addEventListener('click', (e) => {
      const btn = e.target.closest('.howto-tab');
      if (!btn || !btn.dataset.topic) return;
      const allTabs = this.els.howtoTabs.querySelectorAll('.howto-tab');
      allTabs.forEach((tab) => {
        const active = tab === btn;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', String(active));
      });
      this.howtoShowcase?.setTopic(btn.dataset.topic);
      this.howtoShowcase?.updateAndRender(0, this.preferences.reducedMotion);
    }, opts);

    this.els.btnTutorialSkip?.addEventListener('click', (e) => {
      if (e.detail > 0) e.currentTarget.blur();
      this.actions.onSkipTutorial?.();
    }, opts);
    this.els.btnTutorialNext?.addEventListener('click', (e) => {
      if (e.detail > 0) e.currentTarget.blur();
      this.actions.onAdvanceTutorial?.();
    }, opts);

    // HUD Controls (blur after pointer clicks so Space always controls pause)
    this.els.btnRotorSpeed.addEventListener('click', (e) => {
      if (e.detail > 0) e.currentTarget.blur();
      const next = this.actions.onCycleRotorSpeed?.();
      if (next !== undefined) {
        this.els.btnSettingRotorSpeed.textContent = `${next.toFixed(2).replace(/\.00$/, '.0')}×`;
      }
    }, opts);
    this.els.btnMute.addEventListener('click', (e) => {
      if (e.detail > 0) e.currentTarget.blur();
      this.actions.onToggleMute();
    }, opts);
    this.els.btnFullscreen?.addEventListener('click', (e) => {
      if (e.detail > 0) e.currentTarget.blur();
      this.toggleFullscreen();
    }, opts);
    this.els.btnRestartHud.addEventListener('click', (e) => {
      if (e.detail > 0) e.currentTarget.blur();
      this.actions.onRestart();
    }, opts);
    this.els.btnPause.addEventListener('click', (e) => {
      if (e.detail > 0) e.currentTarget.blur();
      this.actions.onPauseToggle();
    }, opts);

    document.addEventListener(
      'fullscreenchange',
      () => {
        this._syncFullscreenState(Boolean(document.fullscreenElement));
        this.actions.onViewportResize?.();
      },
      opts
    );

    // Pause / Complete / Game Over / Confirm Overlays
    this.els.btnResume.addEventListener('click', () => this.actions.onResume(), opts);
    this.els.btnPausedRestart.addEventListener('click', () => {
      if (!this._hasRunProgress) {
        this.actions.onRestart();
        return;
      }
      this.openConfirm({
        badge: 'Restart Stage',
        title: 'Restart Current Stage?',
        message: 'Restarting clears your current score, combo streak, and DC flow progress for this run.',
        confirmLabel: 'Restart',
        onConfirm: () => this.actions.onRestart(),
      });
    }, opts);
    this.els.btnPausedMenu.addEventListener('click', () => {
      if (!this._hasRunProgress) {
        this.setMenuView(MENU_VIEWS.HOME);
        this.actions.onReturnToMenu();
        return;
      }
      this.openConfirm({
        badge: 'Leave Stage',
        title: 'Quit to Main Menu?',
        message: 'Current stage progress and unsaved run score will be discarded.',
        confirmLabel: 'Quit to Menu',
        onConfirm: () => {
          this.setMenuView(MENU_VIEWS.HOME);
          this.actions.onReturnToMenu();
        },
      });
    }, opts);

    this.els.btnConfirmCancel?.addEventListener('click', () => this.closeConfirm(), opts);
    this.els.btnConfirmAccept?.addEventListener('click', () => this.acceptConfirm(), opts);
    this.els.overlayConfirm?.addEventListener('click', (e) => {
      if (e.target === this.els.overlayConfirm) {
        this.closeConfirm();
      }
    }, opts);

    this.els.btnNextLevel.addEventListener('click', () => this.actions.onNextLevel(), opts);
    this.els.btnCompleteReplay.addEventListener('click', () => this.actions.onRestart(), opts);
    this.els.btnCompleteMenu.addEventListener('click', () => {
      this.setMenuView(MENU_VIEWS.HOME);
      this.actions.onReturnToMenu();
    }, opts);

    this.els.btnRetryLevel.addEventListener('click', () => this.actions.onRestart(), opts);
    this.els.btnGameoverMenu.addEventListener('click', () => {
      this.setMenuView(MENU_VIEWS.HOME);
      this.actions.onReturnToMenu();
    }, opts);
  }

  setMenuView(view) {
    this.menuView = view;
    this.els.menuPanel.dataset.menuView = view;
    for (const [key, el] of Object.entries(this.els.menuViews)) {
      if (!el) continue;
      el.hidden = key !== view;
    }
  }

  _syncToggleButton(btn, isOn) {
    btn.classList.toggle('is-on', isOn);
    btn.setAttribute('aria-pressed', String(isOn));
    btn.textContent = isOn ? 'ON' : 'OFF';
  }

  _renderLevelCards(selectedId, unlockedId = 1, completedIds = new Set(), bestScores = {}) {
    this.els.levelGrid.innerHTML = '';

    for (const level of LEVELS) {
      const isLocked = level.id > unlockedId;
      const isCompleted = completedIds.has(level.id);

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'level-card';
      card.setAttribute('role', 'listitem');
      if (isLocked) {
        card.classList.add('is-locked');
        card.disabled = true;
        card.setAttribute('aria-disabled', 'true');
      } else {
        if (level.id === selectedId) card.classList.add('is-selected');
        if (isCompleted) card.classList.add('is-completed');
      }

      const num = document.createElement('span');
      num.className = 'level-card__num';
      num.textContent = `Stage ${level.id} · ${level.difficulty}`;

      const name = document.createElement('span');
      name.className = 'level-card__name';
      name.textContent = level.name;

      const meta = document.createElement('span');
      meta.className = 'level-card__meta';
      meta.textContent = isLocked
        ? `Clear Stage ${level.id - 1} to unlock`
        : `${level.nodes.length} nodes · ${level.horizontalRails.length}×${level.verticalRails.length} rails`;

      card.append(num, name, meta);

      if (!isLocked && isCompleted && bestScores[level.id] !== undefined) {
        const best = document.createElement('span');
        best.className = 'level-card__best';
        best.textContent = `Best ${String(bestScores[level.id]).padStart(4, '0')}`;
        card.appendChild(best);
      }

      card.addEventListener('click', () => {
        if (isLocked) return;
        this.actions.onSelectLevel(level.id);
        this._highlightSelectedLevel(level.id, unlockedId, completedIds);
      });

      this.els.levelGrid.appendChild(card);
    }

    this._updateLevelSummaryText(selectedId, unlockedId);
  }

  _highlightSelectedLevel(selectedId, unlockedId, completedIds) {
    const cards = this.els.levelGrid.querySelectorAll('.level-card');
    cards.forEach((card, index) => {
      const id = index + 1;
      const isLocked = id > unlockedId;
      card.classList.toggle('is-selected', !isLocked && id === selectedId);
      if (completedIds) {
        card.classList.toggle('is-completed', !isLocked && completedIds.has(id));
      }
    });
    this._updateLevelSummaryText(selectedId, unlockedId);
  }

  _updateLevelSummaryText(selectedId, unlockedId = 1) {
    const active = LEVELS.find((l) => l.id === selectedId) || LEVELS[0];
    this.els.menuPlayStageName.textContent = `Stage ${active.id}: ${active.name}`;
    this.els.menuSelectedSummary.textContent = `${unlockedId}/${LEVELS.length} Unlocked • ${active.amphitheater}`;
    const objText = active.objective?.summary || active.tuningNote;
    this.els.levelPreviewNote.textContent = `Stage ${active.id} Objective: ${objText}`;
  }

  syncState(snapshot) {
    const {
      state,
      selectedLevelId,
      unlockedLevelId = 1,
      completedLevelIds,
      bestScores = {},
      level,
      score = 0,
      stability = 100,
      stageSyncPercent = 0,
      bestCombo = 0,
      timerSeconds = 0,
      faultReason,
    } = snapshot;

    this.els.app.dataset.gameState = state;
    this._hasRunProgress = timerSeconds >= 2 || score > 0;
    this.syncUserPrefs({
      reducedMotion: snapshot.reducedMotion,
      showHints: snapshot.showHints,
      rotorSpeedMultiplier: snapshot.rotorSpeedMultiplier,
      graphicsQuality: snapshot.graphicsQuality,
    });

    for (const [overlayState, el] of Object.entries(this.els.overlays)) {
      if (!el) continue;
      el.hidden = overlayState !== state;
    }

    if (state === GAME_STATES.PLAYING) {
      this.closeConfirm();
    }

    if (state === GAME_STATES.MENU) {
      this._resetScoreAnimation(0);
      this._renderLevelCards(selectedLevelId, unlockedLevelId, completedLevelIds, bestScores);
      this._syncCareerStats(snapshot.stats);
      this._syncSavedSessionButton(snapshot.savedSession);
    } else if (state === GAME_STATES.PLAYING && score === 0) {
      this._resetScoreAnimation(0);
    } else if (state === GAME_STATES.PAUSED && level) {
      this.els.pausedStageLabel.textContent = `Stage ${level.id} — ${level.name}`;
    } else if (state === GAME_STATES.LEVEL_COMPLETE && level) {
      const isFinal = level.id >= LEVELS.length;
      this.els.completePanel.classList.toggle('is-grand-victory', isFinal);
      this.els.completeBadge.textContent = isFinal
        ? 'Grand Amphitheater Mastered'
        : 'Harmonic Continuity Locked';
      this.els.completeTitle.textContent = isFinal ? 'Grand Victory!' : 'Stage Complete';
      this.els.completeSummary.textContent = isFinal
        ? 'All 8 percussion amphitheater commutator circuits stabilized!'
        : `${level.name} DC flow stabilized across all commutator rails.`;
      this.els.completeUnlockNote.textContent = isFinal
        ? `All ${LEVELS.length} Stages Complete`
        : `Stage ${level.id + 1} Unlocked`;

      this.els.completeScoreStat.textContent = String(score).padStart(4, '0');
      this.els.completeTimeStat.textContent = formatTimer(timerSeconds);
      this.els.completeComboStat.textContent = `×${bestCombo}`;
      this.els.completeStabilityStat.textContent = `${stability}%`;
      this.els.btnNextLevel.textContent = isFinal ? 'Play Again (Stage 1)' : 'Next Level';
    } else if (state === GAME_STATES.GAME_OVER) {
      this.els.gameoverReason.textContent = faultReason || 'DC continuity was interrupted.';
      this.els.gameoverScoreStat.textContent = String(score).padStart(4, '0');
      this.els.gameoverSyncStat.textContent = `${stageSyncPercent}%`;
      this.els.gameoverComboStat.textContent = `×${bestCombo}`;
      this.els.gameoverTimeStat.textContent = formatTimer(timerSeconds);
    }

    const isInStage = state === GAME_STATES.PLAYING || state === GAME_STATES.PAUSED;
    this.els.btnPause.disabled = !isInStage;
    this.els.btnRestartHud.disabled = !isInStage;

    const completedTut = Boolean(snapshot.tutorialCompleted);
    if (this.els.btnMenuTutorial) {
      this.els.btnMenuTutorial.textContent = completedTut ? 'Replay Tutorial' : 'Guided Tutorial';
    }
    if (this.els.btnHowtoTutorial) {
      this.els.btnHowtoTutorial.textContent = completedTut ? 'Replay Tutorial' : 'Start Guided Tutorial';
    }
    if (state !== GAME_STATES.PLAYING && this.els.tutorialBanner) {
      this.els.tutorialBanner.hidden = true;
    }
  }

  updateTutorialBanner(tutorialState) {
    if (!this.els.tutorialBanner) return;
    if (!tutorialState || !tutorialState.active) {
      this.els.tutorialBanner.hidden = true;
      return;
    }
    this.els.tutorialBanner.hidden = false;
    this.els.tutorialStepBadge.textContent = tutorialState.badge;
    this.els.tutorialStepTitle.textContent = tutorialState.title;
    this.els.tutorialStepBody.textContent = tutorialState.body;
    this.els.tutorialStepHint.textContent = tutorialState.hint;
    this.els.btnTutorialNext.hidden = !tutorialState.allowManualNext;
    this.els.btnTutorialNext.textContent = tutorialState.nextLabel || 'Next →';
  }

  animateHowTo(dt, reducedMotion = false) {
    if (
      this.els.app.dataset.gameState === GAME_STATES.MENU &&
      this.menuView === MENU_VIEWS.HOWTO
    ) {
      this.howtoShowcase?.updateAndRender(dt, reducedMotion);
    }
  }

  updateHud({
    level,
    score = 0,
    stability = 100,
    flowPercent = 0,
    stageSyncPercent = 0,
    circuitStatus = 'FLOWING',
    connectedNodes = 0,
    totalNodes = 0,
    comboStreak = 0,
    bestCombo = 0,
    successfulSwitches = 0,
    clutchTimings = 0,
    rotorRpm = 0,
    rotorSpeedMultiplier = 1.0,
    lives = 3,
    maxLives = 3,
    timerSeconds = 0,
    anyRotorDampened = false,
    anyDampenerActive = false,
    anyDampenerTelegraphing = false,
    totalLevels = 8,
  }) {
    if (!level) return;
    this.els.hudAmphitheater.textContent = level.amphitheater;
    this.els.hudLevelName.textContent = level.name;

    this._animateScoreTo(score);
    this._updateComboBadge(comboStreak);
    this.els.hudLevelValue.textContent = `${level.id}/${totalLevels} · ${stageSyncPercent}%`;

    const isFault = circuitStatus === 'OPEN' || circuitStatus === 'SHORT';
    const isPartial = circuitStatus === 'PARTIAL';
    const isCriticalStab = stability < 35 || isFault;
    const isUnstableStab = !isCriticalStab && (stability < 60 || isPartial);

    this.els.hudFlowPill.classList.toggle('is-critical', isCriticalStab);
    this.els.hudFlowPill.classList.toggle('is-unstable', isUnstableStab);
    this.els.hudFlowBar.style.width = `${flowPercent}%`;
    this.els.hudFlowBar.classList.toggle('is-fault', isFault);
    this.els.hudFlowBar.classList.toggle('is-partial', isPartial);
    this.els.hudFlowWrap.setAttribute('aria-valuenow', String(flowPercent));
    this.els.hudFlowValue.classList.toggle('is-fault', isFault);
    this.els.hudFlowValue.textContent =
      circuitStatus === 'SHORT'
        ? 'SHORT'
        : circuitStatus === 'OPEN'
          ? 'OPEN'
          : `${flowPercent}%`;

    const speedLabel = `${rotorSpeedMultiplier.toFixed(2).replace(/\.00$/, '.0')}×`;
    this.els.hudRotorSpeedValue.textContent = `${rotorRpm} RPM · ${speedLabel}`;
    this.els.btnSettingRotorSpeed.textContent = speedLabel;
    this.els.hudTimerValue.textContent = formatTimer(timerSeconds);

    const pips = this.els.hudLivesPips.querySelectorAll('.life-pip');
    pips.forEach((pip, idx) => {
      pip.classList.toggle('is-lost', idx >= lives);
    });
    this.els.hudLivesPips.setAttribute('aria-label', `${lives} of ${maxLives} lives`);
    this.els.hudLivesPill.classList.toggle('is-low-lives', lives <= 1);

    this.els.hudStabilityBadge.textContent = `Stab ${stability}%`;
    this.els.hudStabilityBadge.classList.toggle('is-critical', isCriticalStab);
    this.els.hudStabilityBadge.classList.toggle('is-unstable', isUnstableStab);

    this.els.statusDampenerDot.classList.toggle('is-fault', isFault);
    this.els.statusDampenerDot.classList.toggle(
      'is-active',
      !isFault && (Boolean(anyRotorDampened) || Boolean(anyDampenerActive))
    );

    if (circuitStatus === 'SHORT') {
      this.els.statusDampenerText.textContent = 'Short Circuit Fault!';
    } else if (circuitStatus === 'OPEN') {
      this.els.statusDampenerText.textContent = 'Circuit Broken (0% DC)';
    } else if (anyRotorDampened || anyDampenerActive) {
      this.els.statusDampenerText.textContent = `Dampener Clamped · ${connectedNodes}/${totalNodes} Nodes`;
    } else if (anyDampenerTelegraphing) {
      this.els.statusDampenerText.textContent = `Dampener Arming · Clutch Window!`;
    } else if (circuitStatus === 'PARTIAL') {
      this.els.statusDampenerText.textContent = `Partial DC (${connectedNodes}/${totalNodes} Nodes)`;
    } else {
      const obj = level.objective;
      const missingHint =
        stageSyncPercent >= 99 && obj
          ? this._getRemainingObjectiveHint(obj, { successfulSwitches, bestCombo, clutchTimings })
          : '';
      this.els.statusDampenerText.textContent =
        missingHint || `DC Flowing (${connectedNodes}/${totalNodes} Nodes)`;
    }
  }

  _getRemainingObjectiveHint(obj, { successfulSwitches = 0, bestCombo = 0, clutchTimings = 0 }) {
    if (successfulSwitches < (obj.minSwitches || 0)) {
      return `Flow Ready · Perform ${obj.minSwitches - successfulSwitches} Switch!`;
    }
    if (bestCombo < (obj.minBestCombo || 0)) {
      return `Flow Ready · Reach ×${obj.minBestCombo} Combo!`;
    }
    if (clutchTimings < (obj.minClutchTimings || 0)) {
      return `Flow Ready · Land ${obj.minClutchTimings} Clutch Timing!`;
    }
    return '';
  }

  handleEscapeKey() {
    if (this.isConfirmOpen()) {
      this.closeConfirm();
      return true;
    }
    if (
      this.els.app.dataset.gameState === GAME_STATES.MENU &&
      this.menuView !== MENU_VIEWS.HOME
    ) {
      this.setMenuView(MENU_VIEWS.HOME);
      return true;
    }
    return false;
  }

  _resetScoreAnimation(value = 0) {
    if (this._scoreAnimFrame !== null) {
      cancelAnimationFrame(this._scoreAnimFrame);
      this._scoreAnimFrame = null;
    }
    clearTimeout(this._scorePulseTimer);
    clearTimeout(this._comboPulseTimer);
    this._displayedScore = value;
    this._targetScore = value;
    this._lastCombo = 0;
    this.els.hudScoreValue.textContent = String(value).padStart(4, '0');
    this.els.hudScorePill.classList.remove('is-score-bump', 'is-score-drop');
    this.els.hudComboBadge.hidden = true;
  }

  _animateScoreTo(nextScore) {
    if (nextScore === this._targetScore) return;
    const delta = nextScore - this._targetScore;
    this._targetScore = nextScore;

    // Pulse pill on significant score jumps or drops
    if (delta >= 20 || delta < 0) {
      clearTimeout(this._scorePulseTimer);
      this.els.hudScorePill.classList.toggle('is-score-bump', delta > 0);
      this.els.hudScorePill.classList.toggle('is-score-drop', delta < 0);
      this._scorePulseTimer = setTimeout(() => {
        this.els.hudScorePill.classList.remove('is-score-bump', 'is-score-drop');
      }, 240);
    }

    if (this.preferences.reducedMotion) {
      if (this._scoreAnimFrame !== null) {
        cancelAnimationFrame(this._scoreAnimFrame);
        this._scoreAnimFrame = null;
      }
      this._displayedScore = nextScore;
      this.els.hudScoreValue.textContent = String(nextScore).padStart(4, '0');
      return;
    }

    if (this._scoreAnimFrame !== null) return;
    const stepRoll = () => {
      const diff = this._targetScore - this._displayedScore;
      if (Math.abs(diff) <= 1) {
        this._displayedScore = this._targetScore;
        this.els.hudScoreValue.textContent = String(this._displayedScore).padStart(4, '0');
        this._scoreAnimFrame = null;
        return;
      }
      this._displayedScore += Math.sign(diff) * Math.max(1, Math.ceil(Math.abs(diff) * 0.25));
      this.els.hudScoreValue.textContent = String(this._displayedScore).padStart(4, '0');
      this._scoreAnimFrame = requestAnimationFrame(stepRoll);
    };
    this._scoreAnimFrame = requestAnimationFrame(stepRoll);
  }

  _updateComboBadge(comboStreak) {
    const show = comboStreak >= 2;
    this.els.hudComboBadge.hidden = !show;
    if (show) {
      this.els.hudComboBadge.textContent = `×${comboStreak}`;
      if (comboStreak > this._lastCombo) {
        clearTimeout(this._comboPulseTimer);
        this.els.hudComboBadge.classList.add('is-combo-up');
        this._comboPulseTimer = setTimeout(
          () => this.els.hudComboBadge.classList.remove('is-combo-up'),
          180
        );
      }
    }
    this._lastCombo = comboStreak;
  }

  _syncCareerStats(stats) {
    if (!stats || !this.els.statCareerScore) return;
    this.els.statCareerScore.textContent = String(stats.totalScore || 0).padStart(4, '0');
    this.els.statCareerCombo.textContent = `×${stats.bestCombo || 0}`;
    this.els.statCareerSwitches.textContent = String(stats.totalSwitches || 0);
    this.els.statCareerClutch.textContent = String(stats.totalClutchTimings || 0);
  }

  _syncSavedSessionButton(session) {
    if (!this.els.btnMenuResume) return;
    if (!session) {
      this.els.btnMenuResume.hidden = true;
      return;
    }
    const lvl = LEVELS.find((l) => l.id === session.levelId);
    const targetFlow = lvl?.targetFlowSeconds || 10;
    const syncPct = Math.min(99, Math.round((session.flowProgressSeconds / targetFlow) * 100));
    this.els.menuResumeStageLabel.textContent = lvl
      ? `Stage ${lvl.id}: ${lvl.name} · ${syncPct}%`
      : `Stage ${session.levelId} · ${syncPct}%`;
    this.els.btnMenuResume.hidden = false;
  }

  syncUserPrefs({ reducedMotion, showHints, rotorSpeedMultiplier, graphicsQuality } = {}) {
    if (typeof reducedMotion === 'boolean') {
      this.preferences.reducedMotion = reducedMotion;
      this.els.app.classList.toggle('is-reduced-motion', reducedMotion);
      this._syncToggleButton(this.els.btnSettingMotion, reducedMotion);
    }
    if (typeof showHints === 'boolean') {
      this.preferences.showHints = showHints;
      this.els.controlBar.classList.toggle('is-hidden-hints', !showHints);
      this._syncToggleButton(this.els.btnSettingHints, showHints);
    }
    if (typeof rotorSpeedMultiplier === 'number') {
      const label = `${rotorSpeedMultiplier.toFixed(2).replace(/\.00$/, '.0')}×`;
      this.els.btnSettingRotorSpeed.textContent = label;
    }
    if (graphicsQuality) {
      this.preferences.graphicsQuality = graphicsQuality;
      this._syncQualityButton(graphicsQuality);
    }
  }

  _syncQualityButton(quality) {
    if (!this.els.btnSettingQuality) return;
    this.els.btnSettingQuality.textContent = String(quality || 'high').toUpperCase();
    this.els.btnSettingQuality.classList.toggle('is-on', quality !== 'low');
  }

  _syncFullscreenState(isFullscreen) {
    if (this.els.btnFullscreen) {
      this.els.btnFullscreen.classList.toggle('is-active', isFullscreen);
      this.els.btnFullscreen.setAttribute('aria-pressed', String(isFullscreen));
    }
    if (this.els.btnFullscreenIcon) {
      this.els.btnFullscreenIcon.textContent = isFullscreen ? '✕' : '⛶';
    }
    if (this.els.btnFullscreenLabel) {
      this.els.btnFullscreenLabel.textContent = isFullscreen ? 'Exit' : 'Full';
    }
    if (this.els.btnSettingFullscreen) {
      this._syncToggleButton(this.els.btnSettingFullscreen, isFullscreen);
    }
  }

  async toggleFullscreen() {
    if (typeof document === 'undefined' || !document.documentElement?.requestFullscreen) {
      this.showToast('Fullscreen mode is unavailable in this browser.', true);
      return false;
    }
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        this.showToast('Exited fullscreen mode');
      } else {
        await document.documentElement.requestFullscreen();
        this.showToast('Fullscreen mode enabled');
      }
      return true;
    } catch {
      this.showToast('Fullscreen request blocked by browser.', true);
      return false;
    }
  }

  isConfirmOpen() {
    return Boolean(this._pendingConfirm);
  }

  openConfirm({ badge = 'Confirm Action', title, message, confirmLabel = 'Confirm', onConfirm }) {
    if (!this.els.overlayConfirm) {
      onConfirm?.();
      return;
    }
    this._pendingConfirm = onConfirm || null;
    this.els.confirmBadge.textContent = badge;
    this.els.confirmTitle.textContent = title || 'Are you sure?';
    this.els.confirmMessage.textContent = message || '';
    this.els.btnConfirmAccept.textContent = confirmLabel;
    this.els.overlayConfirm.hidden = false;
    this.els.btnConfirmCancel?.focus();
  }

  closeConfirm() {
    this._pendingConfirm = null;
    if (this.els.overlayConfirm) {
      this.els.overlayConfirm.hidden = true;
    }
  }

  acceptConfirm() {
    const fn = this._pendingConfirm;
    this.closeConfirm();
    fn?.();
  }

  updateMuteState(muted) {
    this.els.btnMute.classList.toggle('is-muted', muted);
    this.els.btnMuteIcon.textContent = muted ? '✕' : '♪';
    this.els.btnMuteLabel.textContent = muted ? 'Muted' : 'Sound';
    this._syncToggleButton(this.els.btnSettingSound, !muted);
  }

  syncAudioPrefs({ muted, musicVolume, sfxVolume }) {
    this.updateMuteState(Boolean(muted));
    const mPct = Math.round((musicVolume ?? 0.65) * 100);
    const sPct = Math.round((sfxVolume ?? 0.85) * 100);
    this.els.inputMusicVolume.value = String(mPct);
    this.els.valMusicVolume.textContent = `${mPct}%`;
    this.els.inputSfxVolume.value = String(sPct);
    this.els.valSfxVolume.textContent = `${sPct}%`;
  }

  showToast(message, isAlert = false) {
    if (!message) return;
    clearTimeout(this._toastTimer);
    this.els.stageToast.textContent = message;
    this.els.stageToast.classList.toggle('is-alert', Boolean(isAlert));
    this.els.stageToast.classList.add('is-visible');

    this._toastTimer = setTimeout(() => {
      this.els.stageToast.classList.remove('is-visible');
    }, 2200);
  }

  destroy() {
    clearTimeout(this._toastTimer);
    clearTimeout(this._scorePulseTimer);
    clearTimeout(this._comboPulseTimer);
    if (this._scoreAnimFrame !== null) {
      cancelAnimationFrame(this._scoreAnimFrame);
      this._scoreAnimFrame = null;
    }
    this._toastTimer = null;
    this.howtoShowcase?.destroy();
    this._abortController.abort();
  }
}
