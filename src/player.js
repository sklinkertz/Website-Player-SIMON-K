/*!
 * CheesyPlayer – schlanker, eigener HTML5-Videoplayer
 * Spielt MP4 und HLS (.m3u8, über hls.js, wird nur bei Bedarf geladen).
 *
 * Nutzung:
 *   <div data-cheesy-player data-src="video.m3u8" data-poster="poster.jpg"></div>
 *   <script src="player.js"></script>
 *
 * Oder per JS:  CheesyPlayer.mount(element, { src, poster, hlsUrl })
 */
(function (global) {
  'use strict';

  var SCRIPT_BASE = (function () {
    var s = document.currentScript;
    return s && s.src ? s.src.replace(/[^/]*$/, '') : '';
  })();
  var DEFAULT_HLS_URL = SCRIPT_BASE + '../vendor/hls.light.min.js';

  var ICONS = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
    vol: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/></svg>',
    volLow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z"/></svg>',
    mute: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.6 3 2.7-2.7-1.4-1.4-2.7 2.7-2.7-2.7-1.4 1.4 2.7 2.7-2.7 2.7 1.4 1.4 2.7-2.7 2.7 2.7 1.4-1.4z"/></svg>',
    fs: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h5V3H3v7h2zm9-2v2h5v5h2V3zM5 14H3v7h7v-2H5zm14 5h-5v2h7v-7h-2z"/></svg>',
    fsExit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H6v3H3v2h5zm8 0v5h5V6h-3V3zM3 16v2h3v3h2v-5zm13 0v5h2v-3h3v-2z"/></svg>'
  };

  // Zeitformat mit Sekunden: 0:07, 1:23, 1:02:09
  function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    sec = Math.floor(sec);
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    var ss = s < 10 ? '0' + s : '' + s;
    if (h > 0) return h + ':' + (m < 10 ? '0' + m : m) + ':' + ss;
    return m + ':' + ss;
  }

  var hlsLoading = null;
  function loadHls(url) {
    if (global.Hls) return Promise.resolve(global.Hls);
    if (hlsLoading) return hlsLoading;
    hlsLoading = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.onload = function () { global.Hls ? resolve(global.Hls) : reject(new Error('hls.js nicht gefunden')); };
      s.onerror = function () { hlsLoading = null; reject(new Error('hls.js konnte nicht geladen werden: ' + url)); };
      document.head.appendChild(s);
    });
    return hlsLoading;
  }

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html) e.innerHTML = html;
    return e;
  }

  function Player(root, opts) {
    opts = opts || {};
    this.root = root;
    this.src = opts.src || root.getAttribute('data-src');
    this.poster = opts.poster || root.getAttribute('data-poster') || '';
    this.hlsUrl = opts.hlsUrl || root.getAttribute('data-hls-url') || DEFAULT_HLS_URL;
    this.hls = null;
    this._lastVolume = 1;
    this._hideTimer = null;
    this._scrubbing = false;
    this._build();
    this._bind();
    if (this.src) this.load(this.src);
  }

  Player.prototype._build = function () {
    var r = this.root;
    r.classList.add('cp');
    r.setAttribute('tabindex', '0');
    r.innerHTML = '';

    var v = this.video = el('video', 'cp-video');
    v.setAttribute('playsinline', '');
    v.setAttribute('preload', 'metadata');
    if (this.poster) v.poster = this.poster;

    this.bigPlay = el('button', 'cp-bigplay', ICONS.play);
    this.bigPlay.setAttribute('aria-label', 'Abspielen');

    this.errorBox = el('div', 'cp-error');

    var bar = this.bar = el('div', 'cp-controls');

    // Zeitstrahl
    var tl = this.timeline = el('div', 'cp-timeline');
    tl.setAttribute('role', 'slider');
    tl.setAttribute('aria-label', 'Zeitstrahl');
    tl.setAttribute('tabindex', '0');
    this.buffered = el('div', 'cp-tl-buffered');
    this.progress = el('div', 'cp-tl-progress');
    this.thumb = el('div', 'cp-tl-thumb');
    this.tooltip = el('div', 'cp-tl-tooltip');
    var track = el('div', 'cp-tl-track');
    track.appendChild(this.buffered);
    track.appendChild(this.progress);
    tl.appendChild(track);
    tl.appendChild(this.thumb);
    tl.appendChild(this.tooltip);

    var row = el('div', 'cp-row');
    this.playBtn = el('button', 'cp-btn cp-play', ICONS.play);
    this.playBtn.setAttribute('aria-label', 'Abspielen');

    var volWrap = el('div', 'cp-vol');
    this.muteBtn = el('button', 'cp-btn cp-mute', ICONS.vol);
    this.muteBtn.setAttribute('aria-label', 'Stumm schalten');
    this.volSlider = el('input', 'cp-vol-slider');
    this.volSlider.type = 'range';
    this.volSlider.min = '0';
    this.volSlider.max = '1';
    this.volSlider.step = '0.01';
    this.volSlider.value = '1';
    this.volSlider.setAttribute('aria-label', 'Lautstärke');
    volWrap.appendChild(this.muteBtn);
    volWrap.appendChild(this.volSlider);

    this.time = el('div', 'cp-time');
    this.time.innerHTML = '<span class="cp-cur">0:00</span> / <span class="cp-dur">0:00</span>';
    this.curEl = this.time.querySelector('.cp-cur');
    this.durEl = this.time.querySelector('.cp-dur');

    var spacer = el('div', 'cp-spacer');
    this.fsBtn = el('button', 'cp-btn cp-fs', ICONS.fs);
    this.fsBtn.setAttribute('aria-label', 'Vollbild');

    row.appendChild(this.playBtn);
    row.appendChild(volWrap);
    row.appendChild(this.time);
    row.appendChild(spacer);
    row.appendChild(this.fsBtn);

    bar.appendChild(tl);
    bar.appendChild(row);

    r.appendChild(v);
    r.appendChild(this.bigPlay);
    r.appendChild(this.errorBox);
    r.appendChild(bar);
  };

  Player.prototype.load = function (src) {
    var self = this, v = this.video;
    this.src = src;
    this._clearError();
    if (this.hls) { this.hls.destroy(); this.hls = null; }

    var isHls = /\.m3u8(\?|#|$)/i.test(src);
    if (!isHls) { v.src = src; return; }

    var hasMSE = !!(global.MediaSource || global.ManagedMediaSource || global.WebKitMediaSource);
    var nativeHls = !!v.canPlayType('application/vnd.apple.mpegurl');

    // Ohne MediaSource (z. B. ältere iPhones) bleibt nur natives HLS.
    if (!hasMSE && nativeHls) { v.src = src; return; }

    loadHls(this.hlsUrl).then(function (Hls) {
      if (!Hls.isSupported()) {
        if (nativeHls) { v.src = src; return; }
        self._showError('Dieser Browser kann den Videostream nicht abspielen.');
        return;
      }
      var hls = self.hls = new Hls({ capLevelToPlayerSize: true });
      hls.on(Hls.Events.ERROR, function (_e, data) {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad();
        else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
        else self._showError('Video konnte nicht geladen werden.');
      });
      hls.loadSource(src);
      hls.attachMedia(v);
    }).catch(function (err) {
      if (nativeHls) { v.src = src; return; }
      self._showError(err.message);
    });
  };

  Player.prototype._bind = function () {
    var self = this, v = this.video, r = this.root;

    var toggle = function () { self.togglePlay(); };
    this.playBtn.addEventListener('click', toggle);
    this.bigPlay.addEventListener('click', toggle);
    v.addEventListener('click', toggle);
    v.addEventListener('dblclick', function () { self.toggleFullscreen(); });

    v.addEventListener('play', function () { self._updatePlay(); self._scheduleHide(); });
    v.addEventListener('pause', function () { self._updatePlay(); self._showControls(); });
    v.addEventListener('ended', function () { self._updatePlay(); self._showControls(); });
    v.addEventListener('timeupdate', function () { if (!self._scrubbing) self._updateTime(); });
    v.addEventListener('durationchange', function () { self._updateTime(); });
    v.addEventListener('loadedmetadata', function () { self._updateTime(); });
    v.addEventListener('progress', function () { self._updateBuffered(); });
    v.addEventListener('volumechange', function () { self._updateVolume(); });
    v.addEventListener('waiting', function () { r.classList.add('cp-loading'); });
    v.addEventListener('playing', function () { r.classList.remove('cp-loading'); });
    v.addEventListener('canplay', function () { r.classList.remove('cp-loading'); });
    v.addEventListener('error', function () {
      if (!self.hls) self._showError('Video konnte nicht geladen werden.');
    });

    // Lautstärke
    this.muteBtn.addEventListener('click', function () { self.toggleMute(); });
    this.volSlider.addEventListener('input', function () {
      var val = parseFloat(self.volSlider.value);
      v.volume = val;
      v.muted = val === 0;
      if (val > 0) self._lastVolume = val;
    });

    // Vollbild
    this.fsBtn.addEventListener('click', function () { self.toggleFullscreen(); });
    var onFs = function () { self._updateFs(); };
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);

    // Zeitstrahl: klicken und ziehen
    var tl = this.timeline;
    var seekFromEvent = function (e) {
      var rect = tl.getBoundingClientRect();
      var x = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
      var pct = Math.min(Math.max(x / rect.width, 0), 1);
      return pct;
    };
    var onMove = function (e) {
      if (!self._scrubbing) return;
      var pct = seekFromEvent(e);
      self._renderProgress(pct, pct * (v.duration || 0));
      if (e.cancelable) e.preventDefault();
    };
    var onUp = function (e) {
      if (!self._scrubbing) return;
      self._scrubbing = false;
      r.classList.remove('cp-scrubbing');
      var pct = e.changedTouches
        ? Math.min(Math.max((e.changedTouches[0].clientX - tl.getBoundingClientRect().left) / tl.getBoundingClientRect().width, 0), 1)
        : seekFromEvent(e);
      if (isFinite(v.duration)) v.currentTime = pct * v.duration;
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
    };
    tl.addEventListener('pointerdown', function (e) {
      if (!isFinite(v.duration)) return;
      self._scrubbing = true;
      r.classList.add('cp-scrubbing');
      onMove(e);
      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
    });
    tl.addEventListener('pointermove', function (e) {
      if (!isFinite(v.duration)) return;
      var pct = seekFromEvent(e);
      self.tooltip.textContent = formatTime(pct * v.duration);
      self.tooltip.style.left = (pct * 100) + '%';
    });
    tl.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { self.seekBy(-5); e.preventDefault(); e.stopPropagation(); }
      if (e.key === 'ArrowRight') { self.seekBy(5); e.preventDefault(); e.stopPropagation(); }
    });

    // Steuerleiste ausblenden, wenn die Maus ruht
    r.addEventListener('pointermove', function () { self._showControls(); self._scheduleHide(); });
    r.addEventListener('pointerleave', function () { if (!v.paused) r.classList.add('cp-idle'); });

    // Tastatur
    r.addEventListener('keydown', function (e) {
      if (e.target === self.volSlider) return;
      switch (e.key) {
        case ' ': case 'k': self.togglePlay(); break;
        case 'f': self.toggleFullscreen(); break;
        case 'm': self.toggleMute(); break;
        case 'ArrowLeft': self.seekBy(-5); break;
        case 'ArrowRight': self.seekBy(5); break;
        case 'ArrowUp': v.volume = Math.min(1, v.volume + 0.1); v.muted = false; break;
        case 'ArrowDown': v.volume = Math.max(0, v.volume - 0.1); break;
        default: return;
      }
      e.preventDefault();
      self._showControls();
      self._scheduleHide();
    });
  };

  Player.prototype.togglePlay = function () {
    var v = this.video;
    if (v.paused || v.ended) {
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    } else {
      v.pause();
    }
  };

  Player.prototype.seekBy = function (d) {
    var v = this.video;
    if (!isFinite(v.duration)) return;
    v.currentTime = Math.min(Math.max(v.currentTime + d, 0), v.duration);
  };

  Player.prototype.toggleMute = function () {
    var v = this.video;
    if (v.muted || v.volume === 0) {
      v.muted = false;
      if (v.volume === 0) v.volume = this._lastVolume || 1;
    } else {
      this._lastVolume = v.volume;
      v.muted = true;
    }
  };

  Player.prototype.isFullscreen = function () {
    return (document.fullscreenElement || document.webkitFullscreenElement) === this.root;
  };

  Player.prototype.toggleFullscreen = function () {
    var r = this.root, v = this.video;
    if (this.isFullscreen()) {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      return;
    }
    if (r.requestFullscreen) r.requestFullscreen().catch(function () {});
    else if (r.webkitRequestFullscreen) r.webkitRequestFullscreen();
    else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen(); // iPhone
  };

  Player.prototype._updatePlay = function () {
    var playing = !this.video.paused && !this.video.ended;
    this.root.classList.toggle('cp-playing', playing);
    this.playBtn.innerHTML = playing ? ICONS.pause : ICONS.play;
    this.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Abspielen');
  };

  Player.prototype._renderProgress = function (pct, sec) {
    this.progress.style.width = (pct * 100) + '%';
    this.thumb.style.left = (pct * 100) + '%';
    this.curEl.textContent = formatTime(sec);
  };

  Player.prototype._updateTime = function () {
    var v = this.video, d = v.duration;
    var pct = isFinite(d) && d > 0 ? v.currentTime / d : 0;
    this._renderProgress(pct, v.currentTime);
    this.durEl.textContent = formatTime(d);
    this.timeline.setAttribute('aria-valuemin', '0');
    this.timeline.setAttribute('aria-valuemax', isFinite(d) ? Math.floor(d) : 0);
    this.timeline.setAttribute('aria-valuenow', Math.floor(v.currentTime));
    this.timeline.setAttribute('aria-valuetext', formatTime(v.currentTime) + ' von ' + formatTime(d));
  };

  Player.prototype._updateBuffered = function () {
    var v = this.video, b = v.buffered, d = v.duration;
    if (!isFinite(d) || d <= 0 || !b.length) return;
    var end = 0;
    for (var i = 0; i < b.length; i++) {
      if (b.start(i) <= v.currentTime + 0.5) end = Math.max(end, b.end(i));
    }
    this.buffered.style.width = (end / d * 100) + '%';
  };

  Player.prototype._updateVolume = function () {
    var v = this.video;
    var vol = v.muted ? 0 : v.volume;
    this.volSlider.value = String(vol);
    this.volSlider.style.setProperty('--cp-vol', (vol * 100) + '%');
    this.muteBtn.innerHTML = vol === 0 ? ICONS.mute : vol < 0.5 ? ICONS.volLow : ICONS.vol;
    this.muteBtn.setAttribute('aria-label', vol === 0 ? 'Ton an' : 'Stumm schalten');
  };

  Player.prototype._updateFs = function () {
    var fs = this.isFullscreen();
    this.root.classList.toggle('cp-fullscreen', fs);
    this.fsBtn.innerHTML = fs ? ICONS.fsExit : ICONS.fs;
    this.fsBtn.setAttribute('aria-label', fs ? 'Vollbild beenden' : 'Vollbild');
  };

  Player.prototype._showControls = function () {
    this.root.classList.remove('cp-idle');
  };

  Player.prototype._scheduleHide = function () {
    var self = this;
    clearTimeout(this._hideTimer);
    this._hideTimer = setTimeout(function () {
      if (!self.video.paused && !self._scrubbing) self.root.classList.add('cp-idle');
    }, 2500);
  };

  Player.prototype._showError = function (msg) {
    this.errorBox.textContent = msg;
    this.root.classList.add('cp-has-error');
  };
  Player.prototype._clearError = function () {
    this.errorBox.textContent = '';
    this.root.classList.remove('cp-has-error');
  };

  Player.prototype.destroy = function () {
    if (this.hls) this.hls.destroy();
    clearTimeout(this._hideTimer);
    this.video.removeAttribute('src');
    this.video.load();
    this.root.innerHTML = '';
  };

  var CheesyPlayer = {
    mount: function (root, opts) {
      if (root._cheesyPlayer) return root._cheesyPlayer;
      return (root._cheesyPlayer = new Player(root, opts));
    },
    mountAll: function (selector) {
      var nodes = document.querySelectorAll(selector || '[data-cheesy-player]');
      return Array.prototype.map.call(nodes, function (n) { return CheesyPlayer.mount(n); });
    },
    formatTime: formatTime
  };

  global.CheesyPlayer = CheesyPlayer;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { CheesyPlayer.mountAll(); });
  } else {
    CheesyPlayer.mountAll();
  }
})(window);
