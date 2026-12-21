(function (global) {
  'use strict';

  const CB = (global.CB = global.CB || {});

  const BGM_SRC = './audio/bgm-happy-lullaby.mp3'; // Happy Lullaby (song17) by cynicmusic, CC0 (shared with HanziMochi)
  const BGM_VOLUME = 0.16;
  const BGM_INTERVAL_MS = 5000;
  const STORAGE_MUTE_KEY = 'compobee_muted_v1';
  const STORAGE_TTS_KEY = 'compobee_tts_v1';

  let ctx = null;
  let muted = false;
  let ttsAllowed = true;
  let ttsEnabled = true;
  try {
    muted = global.localStorage && global.localStorage.getItem(STORAGE_MUTE_KEY) === '1';
    if (global.localStorage && global.localStorage.getItem(STORAGE_TTS_KEY) === '0') {
      ttsEnabled = false;
    }
  } catch (_) {}

  let bgmEl = null;
  let bgmGain = null;
  let bgmGraphConnected = false;
  let bgmWanted = false;
  let bgmIntervalTimer = null;
  let bgmWaitingUnlock = false;

  // Web Speech API (TTS) state
  let cachedZhVoice = null;
  let activeSpeakCleanup = null;
  let speakSafetyTimer = null;

  function pickZhVoice() {
    if (!global.speechSynthesis || typeof global.speechSynthesis.getVoices !== 'function') return null;
    const voices = global.speechSynthesis.getVoices() || [];
    if (!voices.length) return null;

    const zhVoices = voices.filter(function (v) {
      return /^zh([-_]|$)/i.test(v.lang || '');
    });
    if (!zhVoices.length) return null;

    // Prefer zh-CN / zh-SG natural/enhanced voices
    const preferred = zhVoices.find(function (v) {
      return /zh[-_](CN|SG)/i.test(v.lang) && /tingting|xiaoxiao|yunxi|google|natural|enhanced|premium/i.test(v.name || '');
    }) || zhVoices.find(function (v) {
      return /zh[-_](CN|SG)/i.test(v.lang);
    }) || zhVoices[0];

    cachedZhVoice = preferred;
    return preferred;
  }

  if (global.speechSynthesis && typeof global.speechSynthesis.addEventListener === 'function') {
    global.speechSynthesis.addEventListener('voiceschanged', pickZhVoice);
  }

  function setBgmDucking(ducked) {
    const vol = ducked ? 0.035 : BGM_VOLUME;
    if (bgmGain) {
      bgmGain.gain.value = vol;
    } else if (bgmEl) {
      bgmEl.volume = vol;
    }
  }

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }
    return ctx;
  }

  function clearBgmTimer() {
    if (bgmIntervalTimer !== null) {
      clearTimeout(bgmIntervalTimer);
      bgmIntervalTimer = null;
    }
  }

  function ensureBgmElement() {
    if (bgmEl) return bgmEl;
    if (typeof global.Audio === 'undefined') return null;

    const el = new global.Audio(BGM_SRC);
    el.preload = 'auto';
    el.loop = false; // Manual 5-second interval loop on 'ended'
    el.volume = BGM_VOLUME;

    el.addEventListener('ended', function () {
      clearBgmTimer();
      if (!bgmWanted || muted || (typeof document !== 'undefined' && document.hidden)) {
        return;
      }
      bgmIntervalTimer = setTimeout(function () {
        bgmIntervalTimer = null;
        if (!bgmWanted || muted || (typeof document !== 'undefined' && document.hidden)) {
          return;
        }
        el.currentTime = 0;
        attemptBgmPlay();
      }, BGM_INTERVAL_MS);
    });

    bgmEl = el;
    return bgmEl;
  }

  function attachBgmGainIfSupported() {
    if (bgmGraphConnected || !bgmEl) return;
    const proto = global.location && global.location.protocol;
    if (proto !== 'http:' && proto !== 'https:') return;

    const c = ensureContext();
    if (!c || typeof c.createMediaElementSource !== 'function') return;
    try {
      const src = c.createMediaElementSource(bgmEl);
      bgmGain = c.createGain();
      bgmGain.gain.value = BGM_VOLUME;
      src.connect(bgmGain);
      bgmGain.connect(c.destination);
      bgmEl.volume = 1;
      bgmGraphConnected = true;
    } catch (_) {
      bgmEl.volume = BGM_VOLUME;
    }
  }

  function bindUnlockOnce() {
    if (bgmWaitingUnlock || typeof document === 'undefined') return;
    bgmWaitingUnlock = true;
    const unlock = function () {
      bgmWaitingUnlock = false;
      document.removeEventListener('pointerdown', unlock, true);
      document.removeEventListener('keydown', unlock, true);
      if (bgmWanted && !muted && !document.hidden) {
        attemptBgmPlay();
      }
    };
    document.addEventListener('pointerdown', unlock, true);
    document.addEventListener('keydown', unlock, true);
  }

  function attemptBgmPlay() {
    if (!bgmWanted || muted) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const el = ensureBgmElement();
    if (!el) return;

    attachBgmGainIfSupported();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }
    if (bgmGain) {
      bgmGain.gain.value = BGM_VOLUME;
    } else {
      el.volume = BGM_VOLUME;
    }

    if (!el.paused && !el.ended) return;
    if (el.ended) el.currentTime = 0;

    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(function () {
        bindUnlockOnce();
      });
    }
  }

  function pauseBgmInternal() {
    clearBgmTimer();
    if (bgmEl && !bgmEl.paused) {
      try { bgmEl.pause(); } catch (_) {}
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        pauseBgmInternal();
      } else if (bgmWanted && !muted) {
        attemptBgmPlay();
      }
    });
  }

  function playTone(freq, duration, type, volume, delay, slideToFreq) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime + (delay || 0);
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    if (slideToFreq) {
      osc.frequency.exponentialRampToValueAtTime(slideToFreq, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume || 0.12, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  const AudioCtrl = {
    isMuted: function () { return muted; },

    setMuted: function (val) {
      muted = !!val;
      try {
        if (global.localStorage) {
          global.localStorage.setItem(STORAGE_MUTE_KEY, muted ? '1' : '0');
        }
      } catch (_) {}
      if (muted) {
        pauseBgmInternal();
      } else if (bgmWanted) {
        attemptBgmPlay();
      }
    },

    toggleMute: function () {
      AudioCtrl.setMuted(!muted);
      return muted;
    },

    startBgm: function () {
      bgmWanted = true;
      if (muted) return;
      if (bgmIntervalTimer !== null) return;
      if (bgmEl && !bgmEl.paused && !bgmEl.ended) return;
      attemptBgmPlay();
    },

    stopBgm: function () {
      bgmWanted = false;
      pauseBgmInternal();
    },

    // Blue flower: bright harp/chime
    playBlueFlower: function () {
      playTone(587.33, 0.16, 'sine', 0.13, 0);
      playTone(880.0, 0.22, 'triangle', 0.11, 0.06);
      playTone(1174.66, 0.25, 'sine', 0.08, 0.12);
    },

    // Red flower: soft bubble pop
    playRedFlower: function () {
      playTone(340, 0.11, 'sine', 0.12, 0, 150);
      playTone(220, 0.09, 'triangle', 0.07, 0.05, 110);
    },

    // Drag reorder click: wooden block tap
    playDragTick: function () {
      playTone(460, 0.05, 'triangle', 0.09, 0, 320);
    },

    // Undo / return to map
    playUndo: function () {
      playTone(440, 0.11, 'sine', 0.09, 0, 580);
    },

    // Too far nudge
    playTooFar: function () {
      playTone(260, 0.09, 'sine', 0.08, 0, 210);
    },

    // Check error
    playError: function () {
      playTone(280, 0.15, 'triangle', 0.11, 0, 220);
      playTone(220, 0.18, 'triangle', 0.1, 0.12, 180);
    },

    // Victory fanfare
    playVictory: function () {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      const delays = [0, 0.09, 0.18, 0.28, 0.40];
      notes.forEach(function (n, idx) {
        playTone(n, idx === 4 ? 0.45 : 0.18, 'triangle', 0.13, delays[idx]);
      });
    },

    canSpeak: function () {
      return !!(global.speechSynthesis && typeof global.SpeechSynthesisUtterance === 'function');
    },

    isTtsAllowed: function () {
      return ttsAllowed && AudioCtrl.canSpeak();
    },

    setTtsAllowed: function (val) {
      ttsAllowed = val !== false;
      if (!ttsAllowed) {
        AudioCtrl.stopSpeak();
      }
    },

    isTtsEnabled: function () {
      return ttsAllowed && ttsEnabled && AudioCtrl.canSpeak();
    },

    setTtsEnabled: function (val) {
      ttsEnabled = !!val;
      try {
        if (global.localStorage) {
          global.localStorage.setItem(STORAGE_TTS_KEY, ttsEnabled ? '1' : '0');
        }
      } catch (_) {}
      if (!ttsEnabled) {
        AudioCtrl.stopSpeak();
      }
    },

    toggleTts: function () {
      if (!ttsAllowed) return false;
      AudioCtrl.setTtsEnabled(!ttsEnabled);
      return AudioCtrl.isTtsEnabled();
    },

    speakIfEnabled: function (text, onEnd) {
      if (!AudioCtrl.isTtsEnabled()) return false;
      return AudioCtrl.speak(text, onEnd);
    },

    stopSpeak: function () {
      if (speakSafetyTimer !== null) {
        clearTimeout(speakSafetyTimer);
        speakSafetyTimer = null;
      }
      if (activeSpeakCleanup) {
        const fn = activeSpeakCleanup;
        activeSpeakCleanup = null;
        fn();
      }
      setBgmDucking(false);
      if (global.speechSynthesis) {
        try { global.speechSynthesis.cancel(); } catch (_) {}
      }
    },

    speak: function (text, onEnd) {
      if (!AudioCtrl.canSpeak()) return false;
      const clean = String(text || '').trim();
      if (!clean) return false;

      AudioCtrl.stopSpeak();

      const utter = new global.SpeechSynthesisUtterance(clean);
      const voice = cachedZhVoice || pickZhVoice();
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang || 'zh-CN';
      } else {
        utter.lang = 'zh-CN';
      }
      utter.rate = 0.88;
      utter.pitch = 1.03;
      utter.volume = 1.0;

      let finished = false;
      const done = function () {
        if (finished) return;
        finished = true;
        if (speakSafetyTimer !== null) {
          clearTimeout(speakSafetyTimer);
          speakSafetyTimer = null;
        }
        if (activeSpeakCleanup === done) {
          activeSpeakCleanup = null;
        }
        setBgmDucking(false);
        if (typeof onEnd === 'function') onEnd();
      };

      activeSpeakCleanup = done;
      utter.onend = done;
      utter.onerror = done;

      setBgmDucking(true);
      try {
        global.speechSynthesis.speak(utter);
        // Safety fallback in case mobile Safari skips onend
        speakSafetyTimer = setTimeout(done, Math.max(4000, clean.length * 420 + 2000));
        return true;
      } catch (_) {
        done();
        return false;
      }
    }
  };

  CB.Audio = AudioCtrl;
})(window);
