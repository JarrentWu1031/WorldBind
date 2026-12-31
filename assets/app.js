(() => {
  'use strict';
  const cases = window.WORLDBIND_CASES;
  if (!Array.isArray(cases)) return;
  const teasers = Array.isArray(window.WORLDBIND_TEASERS) ? window.WORLDBIND_TEASERS : [];
  const byId = new Map([...teasers, ...cases].map(item => [item.id, item]));
  const cards = [...document.querySelectorAll('.case-card')];
  const filterButtons = [...document.querySelectorAll('[data-filter]')];
  const search = document.getElementById('case-search');
  const motion = document.getElementById('motion-filter');
  const count = document.getElementById('result-count');
  let versionFilter = 'all';
  const formatTime = value => {
    const seconds = Math.max(0, Math.floor(Number(value) || 0));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  };
  function setCardVariant(card, item, variant) {
    const video = item.videos[variant];
    if (!video) return;
    card.dataset.selected = variant;
    const link = card.querySelector('.thumbnail');
    link.href = video.src;
    link.setAttribute('aria-label', `Play ${item.title}, ${variant === 'fast' ? 'Fast' : 'Base'} version`);
    const image = link.querySelector('img');
    image.src = video.poster;
    image.alt = `${item.title}: input view, ${variant === 'fast' ? 'Fast' : 'Base'}`;
    card.querySelector('.duration').textContent = formatTime(video.duration);
    card.querySelector('.media-label').textContent = `${variant === 'fast' ? 'Fast' : 'Base'} · Full sequence`;
    const badge = card.querySelector('[data-card-badge]');
    badge.className = `badge${variant === 'fast' ? ' fast' : ''}`;
    badge.textContent = variant === 'fast' ? 'Fast' : 'Base';
    card.querySelector('.frame-meta').textContent = `${video.frames.toLocaleString('en-US')} frames · ${video.fps} fps`;
    card.querySelectorAll('[data-variant]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.variant === variant)));
  }
  function filterCases() {
    const query = search.value.trim().toLowerCase();
    let visible = 0;
    cards.forEach(card => {
      const item = byId.get(card.dataset.case);
      const versionMatch = versionFilter === 'all' || Boolean(item.videos[versionFilter]);
      const motionMatch = motion.value === 'all' || item.protocol === motion.value;
      const searchMatch = `${item.id} ${item.title} ${item.motion} ${item.protocol} ${item.category}`.toLowerCase().includes(query);
      card.hidden = !(versionMatch && motionMatch && searchMatch);
      if (!card.hidden) {
        visible++;
        if (versionFilter !== 'all') setCardVariant(card, item, versionFilter);
      }
    });
    document.querySelectorAll('.results-section').forEach(section => {
      const shown = [...section.querySelectorAll('.case-card')].filter(card => !card.hidden);
      section.hidden = shown.length === 0;
      const videos = shown.reduce((sum, card) => sum + (versionFilter === 'all' ? Object.keys(byId.get(card.dataset.case).videos).length : 1), 0);
      section.querySelector('.section-meta').textContent = `${shown.length} ${shown.length === 1 ? 'case' : 'cases'} · ${videos} ${videos === 1 ? 'video' : 'videos'}`;
    });
    count.textContent = `${visible} of ${cases.length} cases`;
    document.getElementById('empty-state').hidden = visible !== 0;
  }
  filterButtons.forEach(button => button.addEventListener('click', () => {
    versionFilter = button.dataset.filter;
    filterButtons.forEach(other => other.setAttribute('aria-pressed', String(other === button)));
    filterCases();
  }));
  search.addEventListener('input', filterCases);
  motion.addEventListener('change', filterCases);
  document.getElementById('reset-filters').addEventListener('click', () => {
    search.value = '';
    motion.value = 'all';
    filterButtons.find(button => button.dataset.filter === 'all').click();
    search.focus();
  });
  cards.forEach(card => {
    const item = byId.get(card.dataset.case);
    card.querySelectorAll('[data-variant]').forEach(button => button.addEventListener('click', () => setCardVariant(card, item, button.dataset.variant)));
  });
  const dialog = document.getElementById('player-dialog');
  const first = document.getElementById('video-primary');
  const second = document.getElementById('video-secondary');
  const secondPane = document.getElementById('secondary-pane');
  const stage = document.getElementById('player-stage');
  const modes = document.getElementById('dialog-modes');
  const speed = document.getElementById('playback-speed');
  const seek = document.getElementById('seek-slider');
  const playbackButton = document.getElementById('playback-button');
  const errorBox = document.getElementById('player-error');
  let activeCase = null;
  let activeMode = 'base';
  let focusReturn = null;
  let syncLock = false;
  let generation = 0;
  const videoElements = () => activeMode === 'compare' ? [first, second] : [first];
  const primaryMeta = () => activeCase?.videos[activeMode === 'compare' ? 'base' : activeMode];
  function showError() {
    if (!activeCase) return;
    const metadata = primaryMeta();
    errorBox.replaceChildren(document.createTextNode('This browser could not play the embedded video. '));
    const link = document.createElement('a');
    link.href = metadata.src;
    link.textContent = 'Open the video directly';
    link.target = '_blank';
    link.rel = 'noopener';
    errorBox.append(link);
    errorBox.hidden = false;
  }
  const updatePlaybackButton = () => {
    playbackButton.querySelector('span').textContent = first.paused ? (activeMode === 'compare' ? 'Play together' : 'Play') : 'Pause';
    playbackButton.setAttribute('aria-label', first.paused ? 'Play video' : 'Pause video');
    playbackButton.querySelector('use').setAttribute('href', first.paused ? '#icon-play' : '#icon-pause');
  };
  function updateTime() {
    if (!activeCase) return;
    const metadata = primaryMeta();
    const frame = Math.min(metadata.frames - 1, Math.floor(first.currentTime * metadata.fps));
    seek.value = String(frame);
    seek.setAttribute('aria-valuetext', `Frame ${frame} of ${metadata.frames - 1}`);
    document.getElementById('time-display').textContent = `F${frame} / F${metadata.frames - 1} · ${formatTime(first.currentTime)} / ${formatTime(metadata.duration)}`;
  }
  function seekFrame(frame) {
    if (!activeCase) return;
    const metadata = primaryMeta();
    const time = Math.min(metadata.duration - 1 / metadata.fps, Math.max(0, frame / metadata.fps));
    videoElements().forEach(video => {
      try { video.currentTime = time; } catch { /* Native controls remain available until metadata loads. */ }
    });
    updateTime();
  }
  async function playActive() {
    const currentGeneration = generation;
    const results = await Promise.allSettled(videoElements().map(video => video.play()));
    if (currentGeneration !== generation) return;
    if (results.some(result => result.status === 'rejected')) videoElements().forEach(video => video.pause());
    updatePlaybackButton();
  }
  function setMode(mode, startFrame = 0) {
    generation++;
    [first, second].forEach(video => video.pause());
    activeMode = mode;
    const comparison = mode === 'compare';
    const metadata = primaryMeta();
    stage.classList.toggle('comparison', comparison);
    secondPane.hidden = !comparison;
    modes.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
    first.src = metadata.src;
    first.poster = metadata.poster;
    first.playbackRate = Number(speed.value);
    first.controls = !comparison;
    first.setAttribute('aria-label', `${activeCase.title}, ${comparison || mode === 'base' ? 'Base' : 'Fast'} video`);
    const label = document.getElementById('primary-label');
    label.textContent = comparison || mode === 'base' ? 'Base · 50 steps' : 'Fast · 6 steps';
    label.classList.toggle('fast', mode === 'fast');
    second.removeAttribute('src');
    if (comparison) {
      second.src = activeCase.videos.fast.src;
      second.poster = activeCase.videos.fast.poster;
      second.playbackRate = Number(speed.value);
      second.controls = false;
      second.setAttribute('aria-label', `${activeCase.title}, Fast video`);
    }
    errorBox.hidden = true;
    seek.max = String(metadata.frames - 1);
    seek.value = String(startFrame);
    const bookmarks = document.getElementById('bookmarks');
    bookmarks.replaceChildren();
    let points;
    if (activeCase.kind === 'revisit') {
      const offset = activeCase.id === 'fancy_41' ? 0 : 64;
      points = [{label:'First visit', frame:offset}, ...Array.from({length:7}, (_, i) => ({label:`Revisit ${i + 1}`, frame:offset + 128 * (i + 1)}))];
    } else {
      points = [{label:'Input',frame:0},{label:'Midpoint',frame:Math.floor((metadata.frames-1)/2)},{label:'Final return',frame:metadata.frames-1}];
    }
    points.filter(point => point.frame < metadata.frames).forEach(point => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `${point.label} · F${point.frame}`;
      button.addEventListener('click', () => seekFrame(point.frame));
      bookmarks.append(button);
    });
    document.getElementById('player-note').textContent = comparison
      ? 'Base and Fast use the same input and camera trajectory. Playback and seeking are linked by frame index. Fast uses 6 denoising steps for subsequent chunks and 12 for the initial chunk.'
      : `${metadata.frames.toLocaleString('en-US')} frames · ${metadata.fps} fps · Original playback speed. ${activeCase.summary ? `${activeCase.summary} ` : ''}${activeCase.kind === 'revisit' ? 'Bookmarks revisit the same camera pose across seven cycles. ' : ''}${mode === 'fast' ? 'Fast uses 6 denoising steps for subsequent chunks and 12 for the initial chunk.' : 'Base uses 50 denoising steps.'}`;
    const currentGeneration = generation;
    videoElements().forEach(video => {
      if (startFrame > 0) video.addEventListener('loadedmetadata', () => {
        if (generation === currentGeneration) video.currentTime = startFrame / metadata.fps;
      }, {once:true});
      video.load();
    });
    updateTime();
    updatePlaybackButton();
  }
  const stageVideo = document.getElementById('teaser-stage-video');
  const stagePill = document.getElementById('teaser-stage-pill');
  const stageTime = document.getElementById('teaser-stage-time');
  const stageProgress = document.getElementById('teaser-stage-progress');
  const stageTitle = document.getElementById('teaser-stage-title');
  const stageFrames = document.getElementById('teaser-stage-frames');
  const stageMotion = document.getElementById('teaser-stage-motion');
  const stageCode = document.getElementById('teaser-stage-code');
  const stageDesc = document.getElementById('teaser-stage-desc');
  const stageSeek = document.getElementById('teaser-stage-seek');
  const stageBookmarks = document.getElementById('teaser-stage-bookmarks');
  const stageToggleBtn = document.getElementById('teaser-toggle-play');
  const stageInspectBtn = document.getElementById('teaser-inspect-btn');
  const stagePrevBtn = document.getElementById('teaser-prev');
  const stageNextBtn = document.getElementById('teaser-next');
  const teaserThumbs = [...document.querySelectorAll('[data-teaser-index]')];
  const teaserSpeedButtons = [...document.querySelectorAll('[data-teaser-speed]')];
  let activeTeaserIndex = 0;
  let teaserSpeed = 1;
  let teasersPausedByUser = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
  let teasersShouldResume = false;
  function currentTeaser() {
    return teasers[activeTeaserIndex] || null;
  }
  function updateTeaserPlayUI() {
    if (!stageToggleBtn || !stageVideo) return;
    const paused = stageVideo.paused;
    stageToggleBtn.querySelector('span').textContent = paused ? 'Play' : 'Pause';
    stageToggleBtn.setAttribute('aria-label', paused ? 'Play teaser video' : 'Pause teaser video');
    stageToggleBtn.querySelector('use').setAttribute('href', paused ? '#icon-play' : '#icon-pause');
  }
  function syncTeaserProgress() {
    const item = currentTeaser();
    if (!item || !stageVideo) return;
    const meta = item.videos.base;
    const dur = Number.isFinite(stageVideo.duration) && stageVideo.duration > 0 ? stageVideo.duration : meta.duration;
    const frame = Math.min(meta.frames - 1, Math.floor(stageVideo.currentTime * meta.fps));
    if (stageSeek) {
      stageSeek.value = String(frame);
      stageSeek.setAttribute('aria-valuetext', `Frame ${frame} of ${meta.frames - 1}`);
    }
    if (stageProgress && dur > 0) stageProgress.style.width = `${Math.min(100, (stageVideo.currentTime / dur) * 100)}%`;
    if (stageTime) stageTime.textContent = `F${frame} / F${meta.frames - 1} · ${formatTime(stageVideo.currentTime)} / ${formatTime(dur)}`;
  }
  function seekTeaserFrame(frame) {
    const item = currentTeaser();
    if (!item || !stageVideo) return;
    const meta = item.videos.base;
    const target = Math.min(meta.duration - 1 / meta.fps, Math.max(0, frame / meta.fps));
    try { stageVideo.currentTime = target; } catch { /* Wait for metadata. */ }
    syncTeaserProgress();
  }
  function selectTeaser(index, autoplay = true) {
    if (!stageVideo || teasers.length === 0) return;
    activeTeaserIndex = ((index % teasers.length) + teasers.length) % teasers.length;
    const item = currentTeaser();
    const meta = item.videos.base;
    const shouldPlay = autoplay && !teasersPausedByUser;
    stageVideo.pause();
    stageVideo.src = meta.src;
    stageVideo.poster = meta.poster;
    stageVideo.playbackRate = teaserSpeed;
    stageVideo.load();
    if (stagePill) stagePill.textContent = `Teaser 0${activeTeaserIndex + 1} / 0${teasers.length}`;
    if (stageTitle) stageTitle.textContent = item.title;
    if (stageFrames) stageFrames.textContent = `${meta.frames.toLocaleString('en-US')} frames · ${meta.fps} fps`;
    if (stageMotion) stageMotion.textContent = item.motion === 'Back-facing out-and-back + strafe' ? 'Out-and-back + strafe' : item.motion;
    if (stageCode) stageCode.textContent = item.protocol === 'Out-and-back + strafe' ? 'Loop' : item.protocol;
    if (stageDesc) stageDesc.textContent = item.summary || '';
    if (stageSeek) {
      stageSeek.max = String(meta.frames - 1);
      stageSeek.value = '0';
    }
    if (stageBookmarks) {
      stageBookmarks.replaceChildren();
      const points = [
        { label: 'Input', frame: 0 },
        { label: 'Midpoint', frame: Math.floor((meta.frames - 1) / 2) },
        { label: 'Final return', frame: meta.frames - 1 }
      ];
      points.forEach(point => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = `${point.label} · F${point.frame}`;
        btn.addEventListener('click', () => seekTeaserFrame(point.frame));
        stageBookmarks.append(btn);
      });
    }
    teaserThumbs.forEach((thumb, idx) => thumb.setAttribute('aria-selected', String(idx === activeTeaserIndex)));
    if (shouldPlay) stageVideo.play().catch(() => {});
    syncTeaserProgress();
    updateTeaserPlayUI();
  }
  if (stageVideo && teasers.length > 0) {
    stageVideo.addEventListener('timeupdate', syncTeaserProgress);
    stageVideo.addEventListener('loadedmetadata', () => {
      stageVideo.playbackRate = teaserSpeed;
      syncTeaserProgress();
    });
    stageVideo.addEventListener('play', updateTeaserPlayUI);
    stageVideo.addEventListener('pause', updateTeaserPlayUI);
    stageVideo.addEventListener('click', () => {
      if (stageVideo.paused) {
        teasersPausedByUser = false;
        stageVideo.play().catch(() => {});
      } else {
        teasersPausedByUser = true;
        stageVideo.pause();
      }
      updateTeaserPlayUI();
    });
    stageToggleBtn?.addEventListener('click', () => {
      if (stageVideo.paused) {
        teasersPausedByUser = false;
        stageVideo.play().catch(() => {});
      } else {
        teasersPausedByUser = true;
        stageVideo.pause();
      }
      updateTeaserPlayUI();
    });
    stageSeek?.addEventListener('input', () => seekTeaserFrame(Number(stageSeek.value)));
    stagePrevBtn?.addEventListener('click', () => selectTeaser(activeTeaserIndex - 1));
    stageNextBtn?.addEventListener('click', () => selectTeaser(activeTeaserIndex + 1));
    stageInspectBtn?.addEventListener('click', () => {
      const item = currentTeaser();
      if (!item) return;
      const startFrame = Math.min(item.videos.base.frames - 1, Math.floor(stageVideo.currentTime * item.videos.base.fps));
      openPlayer(item.id, 'base', stageInspectBtn, startFrame);
    });
    teaserThumbs.forEach(thumb => {
      thumb.addEventListener('click', () => selectTeaser(Number(thumb.dataset.teaserIndex)));
      thumb.addEventListener('keydown', event => {
        if (event.key === 'ArrowRight') { event.preventDefault(); selectTeaser(activeTeaserIndex + 1); teaserThumbs[activeTeaserIndex]?.focus(); }
        else if (event.key === 'ArrowLeft') { event.preventDefault(); selectTeaser(activeTeaserIndex - 1); teaserThumbs[activeTeaserIndex]?.focus(); }
      });
    });
    teaserSpeedButtons.forEach(button => button.addEventListener('click', () => {
      teaserSpeed = Number(button.dataset.teaserSpeed) || 1;
      stageVideo.playbackRate = teaserSpeed;
      teaserSpeedButtons.forEach(other => other.setAttribute('aria-pressed', String(other === button)));
    }));
    selectTeaser(0, !teasersPausedByUser);
  }
  function openPlayer(id, mode, trigger, startFrame = 0) {
    const item = byId.get(id);
    if (!item || typeof dialog.showModal !== 'function') return false;
    focusReturn = trigger;
    activeCase = item;
    teasersShouldResume = Boolean(stageVideo && !teasersPausedByUser && !stageVideo.paused);
    stageVideo?.pause();
    document.getElementById('dialog-title').textContent = item.title;
    document.getElementById('dialog-subtitle').textContent = item.kind === 'teaser'
      ? `Teaser · ${item.motion}${item.protocol && item.protocol !== 'Out-and-back + strafe' ? ` (${item.protocol})` : ''}`
      : `${item.id} · ${item.motion} (${item.protocol})${item.kind === 'revisit' ? ' · Seven revisit cycles' : ''}`;
    modes.replaceChildren();
    Object.keys(item.videos).forEach(variant => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = variant === 'base' ? 'Base' : 'Fast';
      button.dataset.mode = variant;
      button.addEventListener('click', () => setMode(variant, Math.floor(first.currentTime * primaryMeta().fps)));
      modes.append(button);
    });
    if (Object.keys(item.videos).length === 2) {
      const compare = document.createElement('button');
      compare.type = 'button';
      compare.textContent = 'Compare';
      compare.dataset.mode = 'compare';
      compare.addEventListener('click', () => setMode('compare', Math.floor(first.currentTime * primaryMeta().fps)));
      modes.append(compare);
    }
    speed.value = '1';
    document.body.classList.add('modal-open');
    dialog.showModal();
    setMode(mode, startFrame);
    return true;
  }
  cards.forEach(card => {
    card.querySelector('.thumbnail').addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (openPlayer(card.dataset.case, card.dataset.selected, event.currentTarget)) event.preventDefault();
    });
    const compare = card.querySelector('.compare-button');
    compare?.addEventListener('click', () => openPlayer(card.dataset.case, 'compare', compare));
  });
  document.querySelectorAll('[data-feature-case]').forEach(link => link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (openPlayer(link.dataset.featureCase, 'base', link)) event.preventDefault();
  }));
  document.getElementById('close-player').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) { const box = dialog.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close(); } });
  dialog.addEventListener('close', () => {
    generation++;
    [first, second].forEach(video => { video.pause(); video.removeAttribute('src'); video.load(); });
    document.body.classList.remove('modal-open');
    activeCase = null;
    if (teasersShouldResume && stageVideo) {
      stageVideo.play().catch(() => {});
      teasersShouldResume = false;
    }
    focusReturn?.focus();
  });
  playbackButton.addEventListener('click', () => {
    if (first.paused) playActive();
    else videoElements().forEach(video => video.pause());
  });
  seek.addEventListener('input', () => seekFrame(Number(seek.value)));
  speed.addEventListener('change', () => videoElements().forEach(video => { video.playbackRate = Number(speed.value); }));
  document.getElementById('fullscreen-button').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (stage.requestFullscreen) await stage.requestFullscreen();
      else if (first.webkitEnterFullscreen) first.webkitEnterFullscreen();
    } catch { /* Fullscreen availability depends on the browser. */ }
  });
  [first, second].forEach(video => {
    video.addEventListener('error', () => { if (video.hasAttribute('src') && dialog.open) showError(); });
    video.addEventListener('play', updatePlaybackButton);
    video.addEventListener('pause', updatePlaybackButton);
    video.addEventListener('ended', () => {
      if (activeMode === 'compare') videoElements().forEach(other => other.pause());
      updatePlaybackButton();
    });
  });
  first.addEventListener('timeupdate', () => {
    updateTime();
    if (activeMode === 'compare' && !syncLock && Number.isFinite(second.duration) && Math.abs(second.currentTime - first.currentTime) > .12) {
      syncLock = true;
      second.currentTime = first.currentTime;
      syncLock = false;
    }
  });
  first.addEventListener('loadedmetadata', updateTime);
  filterCases();

  const copyBtn = document.getElementById('copy-bibtex');
  const bibtexEl = document.getElementById('bibtex-text');
  if (copyBtn && bibtexEl) {
    let copyTimer = null;
    copyBtn.addEventListener('click', async () => {
      const text = bibtexEl.textContent.trim();
      let ok = false;
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.append(ta);
        ta.select();
        try { ok = document.execCommand('copy'); } catch {}
        ta.remove();
      }
      if (!ok) return;
      copyBtn.classList.add('copied');
      copyBtn.querySelector('use')?.setAttribute('href', '#icon-check');
      const label = copyBtn.querySelector('span');
      if (label) label.textContent = 'Copied!';
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copyBtn.classList.remove('copied');
        copyBtn.querySelector('use')?.setAttribute('href', '#icon-copy');
        if (label) label.textContent = 'Copy BibTeX';
      }, 2000);
    });
  }

  // Demo video source switcher (YouTube embed <-> Direct MP4 fallback)
  const demoYt = document.getElementById('demo-yt-frame');
  const demoMp4 = document.getElementById('demo-mp4-player');
  const demoBtns = document.querySelectorAll('[data-demo-source]');
  if (demoYt && demoMp4 && demoBtns.length) {
    demoBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const useMp4 = btn.dataset.demoSource === 'mp4';
        demoBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        demoYt.hidden = useMp4;
        demoMp4.hidden = !useMp4;
        if (!useMp4) {
          if (!demoYt.getAttribute('src') && demoYt.dataset.src) {
            demoYt.src = demoYt.dataset.src;
          }
          try { demoMp4.pause(); } catch {}
        }
      });
    });
  }
})();
