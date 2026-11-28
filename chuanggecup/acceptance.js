(() => {
  'use strict';

  const MINUTE = 60_000;
  const MAX_ATTEMPTS = 3;
  const TILE_HEIGHT = 56;
  const FORMAL_PASSWORD = '202619';
  const questions = [
    { id: '1.1', title: '模块顺序测试', kind: 'sequence', total: 4, max: 10, short: '四列依次点击', rule: '黑块用于对位。请从左到右依次点击四列的任意位置。每漏一列或误击一次扣 3 分。' },
    { id: '1.2', title: '静态画面识别', kind: 'static', total: 10, max: 20, short: '手动移动 · 10 块', rule: '用鼠标滚轮或在屏幕上向下拖动，让黑块进入打击位置。命中得 2 分，误击扣 2 分，未命中的黑块完全滑出底边时计为漏击。' },
    { id: '1.3', title: '基础挑战模式', kind: 'basic', total: 15, max: 25, short: '固定速度 · 15 块', rule: '敲中黑块。正确轨道提前或晚击扣 1 分，点错轨道或漏击各扣 2 分，扣分累计。' },
    { id: '2.1', title: '复杂音符模式', kind: 'complex', total: 20, max: 10, short: '密集与双轨 · 20 块', rule: '共 20 个黑块，双轨同时出现时逐块计数。每漏击一块或误击一次扣 0.5 分。' },
    { id: '2.2', title: '变速模式', kind: 'variable', total: 30, max: 15, short: '三档速度 · 30 块', rule: '共 30 块，沿用调试测评的三档下落速度。每漏击一块或误击一次扣 0.5 分。' },
    { id: '2.3', title: '无限挑战模式', kind: 'infinite', total: null, max: null, short: '递增难度 · 击打记录', rule: '黑块逐块提速，无下落速度上限。预定到达间隔逐渐缩短至约 0.30～0.34 秒。累计 6 次误击或 11 次漏击时结束，记录有效击打、误击、漏击和结束速度。' }
  ];
  const $ = id => document.getElementById(id);
  const app = $('app');
  const arena = $('arena');
  const sequenceSetup = $('sequenceSetup');
  const sequenceDisplay = $('sequenceDisplay');
  const sequencePosition = $('sequencePosition');
  const exitFormalDialog = $('exitFormalDialog');
  const formalPasswordDialog = $('formalPasswordDialog');
  const formalPassword = $('formalPassword');
  const lanes = [...$('lanes').children];
  const records = new Map(questions.map(question => [question.id, []]));
  const screens = [...app.querySelectorAll('.screen')];
  let stage = 'welcome';
  let deadline = 0;
  let warnedFive = false;
  let warnedTime = false;
  let extensionUsed = false;
  let run = null;
  let frame = 0;
  let drag = null;
  let noticeTimeout = 0;
  let screenSweep;

  const voice = new Audio('acceptance-audio/intro.mp3');
  voice.preload = 'auto';
  let audioContext;

  function show(view) {
    screenSweep?.cancel();
    app.dataset.view = view;
    for (const screen of screens) screen.hidden = screen.id !== view;
    app.scrollTop = 0;
    window.scrollTo(0, 0);
    syncFullscreen();
    if (view !== 'game' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      screenSweep = $('screenSweep').animate?.([
        { transform: 'translateX(-105%) skewX(-20deg)', opacity: 0 },
        { opacity: .55, offset: .28 },
        { transform: 'translateX(105%) skewX(-20deg)', opacity: 0 }
      ], { duration: 580, easing: 'cubic-bezier(.22,.65,.26,1)' });
    }
  }

  function notice(message) {
    const item = $('notice');
    item.textContent = message;
    item.hidden = false;
    clearTimeout(noticeTimeout);
    noticeTimeout = setTimeout(() => { item.hidden = true; }, 6500);
  }

  function fullscreenActive() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function syncFullscreen() {
    $('fullscreenButton').hidden = stage === 'welcome' || stage === 'intro' || stage === 'locked' || fullscreenActive();
  }

  function requestFullscreen() {
    const request = app.requestFullscreen || app.webkitRequestFullscreen;
    if (!request || fullscreenActive()) return;
    try {
      const pending = request.call(app);
      pending?.catch(() => syncFullscreen());
    } catch {
      syncFullscreen();
    }
  }

  function enableSound() {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) audioContext ??= new AudioContextClass();
      audioContext?.resume().catch(() => {});
    } catch {
      audioContext = null;
    }
  }

  function tone(frequencies, volume = .09) {
    if (audioContext?.state !== 'running') return;
    const start = audioContext.currentTime;
    frequencies.forEach((frequency, index) => {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const at = start + index * .135;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(.001, at);
      gain.gain.exponentialRampToValueAtTime(volume, at + .015);
      gain.gain.exponentialRampToValueAtTime(.001, at + .18);
      oscillator.connect(gain).connect(audioContext.destination);
      oscillator.start(at);
      oscillator.stop(at + .19);
    });
  }

  async function playVoice(clip, fallback) {
    const source = `acceptance-audio/${clip}.mp3`;
    if (voice.getAttribute('src') !== source) voice.src = source;
    else voice.currentTime = 0;
    try {
      await voice.play();
      return true;
    } catch {
      if (fallback && window.speechSynthesis) {
        const speech = new SpeechSynthesisUtterance(fallback);
        speech.lang = 'zh-CN';
        window.speechSynthesis.speak(speech);
      }
      return false;
    }
  }

  function startIntro() {
    if (stage !== 'welcome') return;
    stage = 'intro';
    enableSound();
    requestFullscreen();
    const counter = $('introCounter');
    const intro = $('intro');
    const steps = intro.querySelectorAll('.countdown-steps i');
    intro.dataset.phase = 'ready';
    counter.classList.remove('go', 'pulse');
    counter.innerHTML = '15<span>分钟</span>';
    $('introCaption').textContent = '最多 15 分钟现场调试准备';
    steps.forEach(step => step.classList.remove('lit'));
    show('intro');
    const started = performance.now();
    const audioStarted = playVoice('intro', '最多十五分钟现场调试准备。五，四，三，二，一，调试开始。');
    const cues = [2.85, 3.85, 4.85, 5.85, 6.85, 7.85];
    let lastCue = -1;
    let showPickerAt = 0;
    let playing = false;
    audioStarted.then(value => { playing = value; });

    function animate(now) {
      // Use the recording's playhead when available, with a wall-clock fallback.
      const seconds = (now - started) / 1000;
      const position = playing && seconds < 12 && !voice.ended ? voice.currentTime : seconds;
      const cue = cues.findLastIndex(time => position >= time);
      if (cue !== lastCue) {
        lastCue = cue;
        intro.dataset.phase = cue === 5 ? 'go' : cue >= 0 ? 'count' : 'ready';
        steps.forEach((step, index) => step.classList.toggle('lit', index <= cue));
        if (cue < 0) {
          counter.innerHTML = '15<span>分钟</span>';
        } else {
          counter.textContent = cue === 5 ? '调试开始' : String(5 - cue);
          counter.classList.toggle('go', cue === 5);
          $('introCaption').textContent = cue === 5 ? '15 分钟调试倒计时已启动' : '现场调试即将开始';
          tone(cue === 5 ? [440, 660, 880] : [400 + cue * 55], .045);
        }
        counter.classList.remove('pulse');
        void counter.offsetWidth;
        counter.classList.add('pulse');
      }
      if (cue === 5 && !showPickerAt) {
        deadline = Date.now() + 15 * MINUTE;
        showPickerAt = now + 950;
      }
      if (showPickerAt && now >= showPickerAt) {
        stage = 'practice';
        updateClock();
        openPicker();
      } else {
        requestAnimationFrame(animate);
      }
    }
    requestAnimationFrame(animate);
  }

  function formatTime(milliseconds) {
    const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  }

  function updateClock() {
    const clock = $('sessionClock');
    clock.hidden = !['practice', 'formal'].includes(stage);
    if (clock.hidden) return;
    const remaining = deadline - Date.now();
    const formal = stage === 'formal';
    $('clockLabel').textContent = formal
      ? remaining <= 0 ? '正式测评超时' : '正式测评剩余'
      : extensionUsed ? '调试加时剩余' : '调试剩余';
    $('clockValue').textContent = remaining <= 0 && formal
      ? `+${formatTime(Math.abs(remaining))}`
      : formatTime(remaining);
    clock.classList.toggle('warning', formal && remaining > 0 && remaining <= 5 * MINUTE);
    clock.classList.toggle('expired', formal && remaining <= 0);

    if (!formal && remaining <= 0) {
      closePractice(true);
      return;
    }
    if (formal && remaining <= 0 && !warnedTime) {
      warnedTime = true;
      warnedFive = true;
      tone([440, 330, 220]);
      void playVoice('time', '正式测评十五分钟已到，当前测评可以继续。');
      notice('正式测评 15 分钟已到，仍可继续测评。');
    } else if (formal && remaining > 0 && remaining <= 5 * MINUTE && !warnedFive) {
      warnedFive = true;
      tone([520, 660]);
      void playVoice('five', '正式测评还剩五分钟。');
      notice('正式测评还剩 5 分钟。');
    }
  }

  function closePractice(expired) {
    if (stage !== 'practice') return;
    stopRun();
    stage = 'locked';
    $('extensionButton').hidden = extensionUsed;
    $('lockedCopy').textContent = expired ? '调试时间已到。' : '现场调试已提前结束。';
    if (expired) {
      tone([440, 330, 220]);
      void playVoice('practice', '调试时间结束，请停止调试。');
    }
    updateClock();
    show('locked');
  }

  function exitFormal() {
    if (stage !== 'formal' || app.dataset.view !== 'picker') return;
    exitFormalDialog.close();
    stopRun();
    voice.pause();
    window.speechSynthesis?.cancel();
    for (const attempts of records.values()) attempts.length = 0;
    clearTimeout(noticeTimeout);
    $('notice').hidden = true;
    stage = 'welcome';
    deadline = 0;
    extensionUsed = false;
    warnedFive = false;
    warnedTime = false;
    updateClock();
    show('welcome');
    $('enterButton').focus({ preventScroll: true });

    const fullscreenElement = document.fullscreenElement || document.webkitFullscreenElement;
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (fullscreenElement === app && exit) {
      const pending = exit.call(document);
      pending?.catch(() => {});
    }
  }

  function startStage(next, minutes) {
    if (stage !== 'locked') return;
    stage = next;
    deadline = Date.now() + minutes * MINUTE;
    enableSound();
    requestFullscreen();
    updateClock();
    openPicker();
  }

  function attemptList(question) {
    return records.get(question.id);
  }

  function highest(question) {
    return Math.max(0, ...attemptList(question).map(attempt => attempt.score ?? 0));
  }

  function nextQuestion(question) {
    const index = questions.indexOf(question);
    // Prefer the next unanswered question in document order, including any skips.
    return questions.slice(index + 1).find(item => !attemptList(item).length)
      ?? questions.slice(0, index).find(item => !attemptList(item).length)
      ?? questions.slice(index + 1).find(item => attemptList(item).length < MAX_ATTEMPTS);
  }

  function openPicker() {
    const formal = stage === 'formal';
    const firstUnplayed = questions.find(question => !attemptList(question).length);
    $('pickerStage').textContent = formal ? '正式测评' : extensionUsed ? '调试加时' : '现场调试';
    $('pickerTitle').textContent = formal ? '选择测评项目' : '安装、校准与试打';
    $('pickerCopy').textContent = formal ? '建议从 1.1 开始。每题最多 3 次，计分项目取最高分。' : '可打开任一项目试打。试打结果不计入正式成绩或正式次数。';
    $('pickerAction').textContent = formal ? '查看成绩汇总' : '准备正式测评';
    $('exitFormalButton').hidden = !formal;
    $('practiceSetup').hidden = formal;
    const groupNames = ['基本要求', '发挥要求'];
    $('modeList').innerHTML = groupNames.map((name, index) => {
      const buttons = questions.slice(index * 3, index * 3 + 3).map(question => {
        const count = attemptList(question).length;
        const allocated = question.max === null ? '' : ` · 满分 ${question.max}`;
        const disabled = formal && count >= MAX_ATTEMPTS;
        const badge = !formal ? '试打' : disabled ? '次数用完' : count ? `已测 ${count}/3` : question === firstUnplayed ? '建议下一项' : '待测';
        return `<button type="button" class="mode-card${formal && question === firstUnplayed ? ' recommended' : ''}" data-question="${question.id}" ${disabled ? 'disabled' : ''}>
          <span class="question-number">${question.id}</span><span><span class="mode-name">${question.title}</span><span class="mode-meta">${question.short}${allocated}</span></span><span class="mode-state">${badge}</span>
        </button>`;
      }).join('');
      return `<section class="mode-group"><h2>${name}</h2>${buttons}</section>`;
    }).join('');
    show('picker');
  }

  function openQuestion(question, fromSummary = false) {
    if (!['formal', 'practice'].includes(stage)) return;
    if (stage === 'practice' && deadline <= Date.now()) {
      closePractice(true);
      return;
    }
    if (stage === 'formal' && attemptList(question).length >= MAX_ATTEMPTS) return;
    stopRun();
    const sequence = question.kind === 'sequence';
    run = {
      question, fromSummary, phase: 'ready', notes: [], clicks: [],
      hits: 0, errors: 0, misses: 0, timingErrors: 0, wrongLane: 0,
      elapsed: 0, speed: 0, lastArrival: 0, group: 0, spawned: 0,
      previousLanes: []
    };
    $('gameMode').textContent = question.id;
    $('gameTitle').textContent = question.title;
    $('readyTitle').textContent = question.title;
    const readyLabel = stage === 'formal'
      ? `正式测评 · 第 ${attemptList(question).length + 1} / 3 次`
      : '现场调试 · 试打';
    $('readyLabel').textContent = readyLabel;
    $('readyCopy').textContent = question.rule;
    $('ready').hidden = sequence;
    sequenceSetup.hidden = !sequence;
    if (sequence) {
      run.notes = lanes.map((_, lane) => createNote(lane));
      run.sequenceNext = 0;
      $('sequenceReadyCopy').textContent = `${readyLabel}。${question.rule}`;
    }
    $('endRunButton').textContent = fromSummary ? '返回汇总' : '返回选题';
    updateHits();
    show('game');
    if (sequence) renderSequence();
  }

  function updateHits() {
    $('hitCount').textContent = run.hits;
    $('errorCount').textContent = run.errors;
    $('missCount').textContent = run.misses;
  }

  function stopRun() {
    cancelAnimationFrame(frame);
    frame = 0;
    run = null;
    drag = null;
    for (const lane of lanes) {
      lane.getAnimations?.().forEach(animation => animation.cancel());
      lane.replaceChildren();
    }
  }

  function randomIndex(length) {
    return Math.floor(Math.random() * length);
  }

  function pickLanes(count, previous) {
    const available = [0, 1, 2, 3].filter(lane => !previous.includes(lane));
    return Array.from({ length: count }, () => available.splice(randomIndex(available.length), 1)[0]);
  }

  function createNote(lane) {
    return { lane, status: 'pending', element: null };
  }

  // Match the published debug chart: times are milliseconds, and travel ends
  // when the tile's bottom reaches the arena edge. Acceptance then judges exit.
  function debugTiming(kind, index) {
    if (kind === 'basic') {
      return { gap: index === 0 ? 3600 : 2450 + randomIndex(500), travel: 2450 };
    }
    if (kind === 'complex') {
      return { gap: index === 0 ? 3600 : 560 + randomIndex(80), travel: 4000 };
    }
    if (kind === 'variable') {
      const interval = index < 10 ? 700 : index < 20 ? 560 : 440;
      const travel = index < 10 ? 4200 : index < 20 ? 3500 : 2900;
      return { gap: index === 0 ? 3600 : interval + randomIndex(30), travel };
    }
    const interval = Math.max(300, 540 - index * 1.14);
    const travel = infiniteTravelTime(index);
    return { gap: index === 0 ? 3500 : interval + randomIndex(40), travel };
  }

  function buildMovingNotes(until) {
    const { kind, total } = run.question;
    while (run.lastArrival < until && (total === null || run.spawned < total)) {
      const double = kind === 'complex' && run.group % 5 === 1;
      const count = total === null ? 1 : Math.min(double ? 2 : 1, total - run.spawned);
      const next = pickLanes(count, run.previousLanes);
      const { gap, travel } = debugTiming(kind, run.group);
      run.lastArrival += gap;
      const spawn = run.lastArrival - travel;
      for (const lane of next) run.notes.push({ ...createNote(lane), spawn, travel });
      run.previousLanes = next;
      run.group++;
      run.spawned += count;
    }
  }

  function startRun() {
    if (!run || run.phase !== 'ready') return;
    if (stage === 'practice' && deadline <= Date.now()) {
      closePractice(true);
      return;
    }
    run.phase = 'running';
    run.start = performance.now();
    const { kind, total } = run.question;
    if (kind === 'sequence') {
      // Keep the preview's tile position when the controls below the arena hide.
      run.sequenceTop = sequencePreviewTop();
      sequenceSetup.hidden = true;
    } else if (kind === 'static') {
      const height = arena.clientHeight;
      const pitch = Math.max(110, Math.round(height * .14));
      for (let i = 0; i < total; i++) {
        const lane = pickLanes(1, run.previousLanes)[0];
        run.notes.push({ ...createNote(lane), distance: -i * pitch });
        run.previousLanes = [lane];
      }
      run.scroll = 0;
      run.lowestInitial = Math.max(0, height * .5 - TILE_HEIGHT);
      run.maxScroll = height - run.lowestInitial + (total - 1) * pitch;
    } else {
      buildMovingNotes(4200);
      run.speed = Math.round(Math.max(1, arena.clientHeight - TILE_HEIGHT) * 1000 / run.notes[0].travel);
    }
    $('ready').hidden = true;
    $('endRunButton').textContent = '结束本题';
    tone([450, 660], .055);
    if (kind === 'sequence') renderSequence();
    else if (kind === 'static') renderStatic();
    else frame = requestAnimationFrame(tick);
  }

  function drawNote(note, top, height) {
    if (!note.element) {
      if (top + TILE_HEIGHT <= 0 || top >= height) return;
      const tile = document.createElement('div');
      tile.className = 'tile';
      tile.style.height = `${TILE_HEIGHT}px`;
      tile.setAttribute('aria-hidden', 'true');
      lanes[note.lane].append(tile);
      note.element = tile;
    }
    note.element.style.transform = `translateY(${top}px)`;
  }

  function sequencePreviewTop() {
    return Math.max(0, arena.clientHeight - TILE_HEIGHT) * sequencePosition.valueAsNumber / 100;
  }

  function renderSequence() {
    const display = sequenceDisplay.value;
    $('sequencePositionControl').hidden = display === 'none';
    const height = arena.clientHeight;
    const top = Math.min(run.sequenceTop ?? sequencePreviewTop(), Math.max(0, height - TILE_HEIGHT));
    for (const note of run.notes) {
      const visible = display === 'all' ? note.lane >= run.sequenceNext
        : display === 'ordered' && note.lane === run.sequenceNext;
      if (visible) drawNote(note, top, height);
      else if (note.element) {
        note.element.remove();
        note.element = null;
      }
    }
  }

  function resolveNote(note, hit) {
    if (note.status !== 'pending') return;
    note.status = hit ? 'hit' : 'miss';
    const tile = note.element;
    note.element = null;
    if (hit) run.hits++;
    else run.misses++;
    if (!tile) return;

    const position = tile.style.transform;
    const feedback = hit && animateHit(tile, [
      { opacity: 1, transform: position },
      { opacity: 0, transform: `${position} scale(.74)` }
    ], 150);
    if (feedback) feedback.finished.then(() => tile.remove(), () => tile.remove());
    else tile.remove();
    return feedback;
  }

  function animateHit(element, keyframes, duration) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    return element.animate?.(keyframes, { duration, easing: 'ease-out' });
  }

  function finishAfterFeedback(reason, feedback) {
    if (!feedback) {
      finishRun(reason);
      return;
    }
    const finishingRun = run;
    finishingRun.phase = 'finishing';
    cancelAnimationFrame(frame);
    const finish = () => {
      if (run === finishingRun) finishRun(reason);
    };
    feedback.finished.then(finish, finish);
  }

  function hasFinished() {
    return run.question.total !== null && run.hits + run.misses === run.question.total;
  }

  function renderStatic() {
    const height = arena.clientHeight;
    for (const note of run.notes) {
      if (note.status !== 'pending') continue;
      const top = run.lowestInitial + run.scroll + note.distance;
      if (top >= height - .001) resolveNote(note, false);
      else drawNote(note, top, height);
    }
    updateHits();
    if (hasFinished()) finishRun('10 个黑块已全部判定。');
  }

  function scrollStatic(delta) {
    if (stage === 'practice' && deadline <= Date.now()) {
      closePractice(true);
      return;
    }
    run.scroll = Math.max(0, Math.min(run.maxScroll, run.scroll + delta));
    renderStatic();
  }

  function tick(now) {
    if (!run || run.phase !== 'running') return;
    if (stage === 'practice' && deadline <= Date.now()) {
      closePractice(true);
      return;
    }
    const height = arena.clientHeight;
    const travelDistance = Math.max(1, height - TILE_HEIGHT);
    const elapsed = now - run.start;
    run.elapsed = elapsed;
    buildMovingNotes(elapsed + 4200);
    const infinite = run.question.kind === 'infinite';
    for (const note of run.notes) {
      if (note.status !== 'pending' || elapsed < note.spawn) continue;
      const speed = travelDistance / note.travel;
      if (infinite) run.speed = Math.round(speed * 1000);
      const top = (elapsed - note.spawn) * speed;
      if (top >= height) {
        resolveNote(note, false);
        if (infinite && run.misses >= 11) {
          finishRun('累计漏击 11 次，挑战结束。');
          return;
        }
      } else {
        drawNote(note, top, height);
      }
    }
    if (infinite) run.notes = run.notes.filter(note => note.status === 'pending');
    updateHits();
    if (hasFinished()) {
      finishRun(`${run.question.total} 个黑块已全部判定。`);
      return;
    }
    frame = requestAnimationFrame(tick);
  }

  function evaluateSequence(clicks) {
    // Longest increasing subsequence drawn from lanes 1–4. An out-of-order
    // click stays provisional until later inputs or the judge end the attempt.
    const ending = [0, 0, 0, 0];
    for (const lane of clicks) {
      ending[lane] = 1 + Math.max(0, ...ending.slice(0, lane));
    }
    const hits = Math.max(...ending);
    return { hits, errors: clicks.length - hits, misses: 4 - hits };
  }

  function currentBasicNote() {
    // A lane remains the current lane until the next black tile starts entering.
    return run.notes.findLast(note => note.spawn <= run.elapsed) ?? run.notes[0];
  }

  function hitLane(event) {
    if (!run || run.phase !== 'running') return;
    if (stage === 'practice' && deadline <= Date.now()) {
      closePractice(true);
      return;
    }
    const hitElement = document.elementFromPoint(event.clientX, event.clientY)?.closest('.lane');
    const lane = lanes.indexOf(hitElement);
    if (lane === -1) return;
    const kind = run.question.kind;
    if (kind === 'sequence') {
      hitElement.getAnimations?.().forEach(animation => animation.cancel());
      const feedback = animateHit(hitElement, [
        { backgroundColor: '#57d7b5', boxShadow: 'inset 0 0 0 3px #269e84' },
        { backgroundColor: '#e5faf5', offset: .45 },
        { backgroundColor: 'transparent', boxShadow: 'inset 0 0 0 0 #269e8400' }
      ], 220);
      run.clicks.push(lane);
      if (lane === run.sequenceNext) {
        run.sequenceNext++;
        renderSequence();
      }
      const score = evaluateSequence(run.clicks);
      run.hits = score.hits;
      run.errors = score.errors;
      updateHits();
      if (run.hits === 4) finishAfterFeedback('四列已完成顺序判定。', feedback);
      return;
    }

    const hit = run.notes.find(note => {
      if (note.lane !== lane || note.status !== 'pending' || !note.element) return false;
      const rect = note.element.getBoundingClientRect();
      return event.clientX >= rect.left && event.clientX < rect.right
        && event.clientY >= rect.top && event.clientY < rect.bottom;
    });
    let feedback;
    if (hit) {
      feedback = resolveNote(hit, true);
      if (kind === 'static' && hit === run.notes.at(-1)) {
        for (const note of run.notes) resolveNote(note, false);
      }
    } else {
      run.errors++;
      if (kind === 'basic') {
        if (currentBasicNote()?.lane === lane) run.timingErrors++;
        else run.wrongLane++;
      }
    }
    updateHits();
    if (kind === 'infinite' && run.errors >= 6) finishRun('累计误击 6 次，挑战结束。');
    else if (hasFinished()) finishAfterFeedback(`${run.question.total} 个黑块已全部判定。`, feedback);
  }

  function scoreBreakdown(question, attempt) {
    const { kind, max } = question;
    const { hits, errors, misses, timingErrors, wrongLane } = attempt;
    if (kind === 'infinite') return null;

    const base = kind === 'static' ? 0 : max;
    const penalty = kind === 'sequence' ? 3 : 0.5;
    let terms;
    if (kind === 'static') {
      terms = [
        { label: '有效击打', count: hits, rate: 2 },
        { label: '误击', count: errors, rate: -2 },
        { label: '漏击', count: misses, rate: 0 }
      ];
    } else if (kind === 'basic') {
      terms = [
        { label: '正确轨道提前或晚击', count: timingErrors, rate: -1 },
        { label: '点错轨道', count: wrongLane, rate: -2 },
        { label: '漏击', count: misses, rate: -2 }
      ];
    } else {
      terms = [
        { label: '误击', count: errors, rate: -penalty },
        { label: '漏击', count: misses, rate: -penalty }
      ];
    }
    const raw = terms.reduce((sum, { count, rate }) => sum + count * rate, base);
    return { base, terms, raw, score: Math.max(0, raw) };
  }

  function finishRun(reason, early = false) {
    if (!run || !['running', 'finishing'].includes(run.phase)) return;
    if (stage === 'practice' && deadline <= Date.now()) {
      closePractice(true);
      return;
    }
    const { question, fromSummary } = run;
    const kind = question.kind;

    if (kind === 'sequence') {
      Object.assign(run, evaluateSequence(run.clicks));
    } else if (early && question.total !== null) {
      run.misses = question.total - run.hits;
    }

    const attempt = {
      hits: run.hits, errors: run.errors, misses: run.misses,
      timingErrors: run.timingErrors, wrongLane: run.wrongLane,
      speed: run.speed, score: scoreBreakdown(question, run)?.score ?? null, reason
    };
    stopRun();

    const formal = stage === 'formal';
    if (formal) attemptList(question).push(attempt);
    const perfect = attempt.score !== null && attempt.score === question.max;
    tone(perfect ? [523, 659, 784, 1047] : [470, 620], .065);
    const allCompleted = formal && questions.every(item => attemptList(item).length);
    if (formal && (fromSummary || allCompleted)) {
      openSummary(question, attempt);
    } else {
      openResult(question, attempt, perfect);
    }
  }

  function stat(label, value, accent = false) {
    return `<div class="score-stat${accent ? ' accent' : ''}"><span>${label}</span><strong>${value}</strong></div>`;
  }

  function scoreCalculation(question, attempt) {
    const breakdown = scoreBreakdown(question, attempt);
    if (!breakdown) return '';
    const { base, terms, raw, score } = breakdown;
    const parts = base === 0 ? [] : [`<span>满分 ${base}</span>`];
    for (const { label, count, rate } of terms) {
      const operator = rate < 0 ? '− ' : parts.length ? '+ ' : '';
      parts.push(`<span>${operator}${count} × ${Math.abs(rate)}（${label}）</span>`);
    }
    parts.push(`<strong>= ${raw} 分</strong>`);
    const floor = raw < 0 ? `<p>本题最低 0 分，实得 <strong>${score} 分</strong>。</p>` : '';
    return `<div class="score-calculation"><div class="score-equation">${parts.join(' ')}</div>${floor}</div>`;
  }

  function attemptStats(question, attempt, formal) {
    const cells = [stat('有效击打', attempt.hits), stat('误击', attempt.errors), stat('漏击', attempt.misses)];
    if (question.kind === 'infinite') {
      cells.push(stat('结束速度', `${attempt.speed} px/s`, true));
    } else {
      cells.unshift(stat('本次得分', `${attempt.score} / ${question.max}`, true));
      if (formal) cells.push(stat('本题最高分', `${highest(question)} / ${question.max}`));
    }
    const calculation = scoreCalculation(question, attempt);
    return `<div class="score-grid">${cells.join('')}</div>${calculation
      ? `<section class="score-explanation" aria-label="本次得分计算"><h2>本次得分计算</h2>${calculation}</section>` : ''}`;
  }

  function attemptHistory(question) {
    const results = attemptList(question);
    if (!results.length) return '';
    return `<ol class="history" aria-label="历次击打记录">${results.map((attempt, index) => {
      const detail = question.kind === 'basic'
        ? `（同轨时机 ${attempt.timingErrors} · 错轨 ${attempt.wrongLane}）` : '';
      const value = attempt.score === null ? `${attempt.speed} px/s` : `${attempt.score} / ${question.max} 分`;
      const calculation = scoreCalculation(question, attempt);
      return `<li><strong>第 ${index + 1} 次</strong><span>${value}</span><span>有效 ${attempt.hits} · 误击 ${attempt.errors}${detail} · 漏击 ${attempt.misses}</span>
        ${calculation ? `<details class="history-calculation"><summary>查看这次算式</summary>${calculation}</details>` : ''}</li>`;
    }).join('')}</ol>`;
  }

  function control(label, action, primary = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.className = `button ${primary ? 'primary' : 'subtle'}`;
    button.addEventListener('click', action);
    return button;
  }

  function openResult(question, attempt, perfect) {
    const formal = stage === 'formal';
    $('resultPanel').classList.toggle('perfect', perfect);
    $('resultStage').textContent = `${formal ? '正式测评' : '调试试打'} · ${question.id} ${question.title}`;
    $('resultTitle').textContent = perfect ? '漂亮，拿下满分！' : question.kind === 'infinite' ? '挑战完成' : '本题测评完成';
    $('resultReason').textContent = attempt.reason;
    $('resultDetails').innerHTML = attemptStats(question, attempt, formal) + (formal ? attemptHistory(question) : '');

    const actions = [];
    if (formal) {
      const next = nextQuestion(question);
      if (next) actions.push(control(`进入下一题 ${next.id}`, () => openQuestion(next), true));
      if (!perfect && attemptList(question).length < MAX_ATTEMPTS) {
        actions.push(control('重测本题', () => openQuestion(question)));
      }
      actions.push(control('查看成绩汇总', () => openSummary(), !next));
      actions.push(control('返回选题', openPicker));
    } else {
      actions.push(control('返回调试选题', openPicker, true));
      actions.push(control('再试一次', () => openQuestion(question)));
      actions.push(control('提前结束调试', () => closePractice(false)));
    }
    $('resultActions').replaceChildren(...actions);
    show('result');
  }

  function openSummary(latestQuestion, latestAttempt) {
    if (stage !== 'formal') return;
    const basic = questions.slice(0, 3).reduce((sum, question) => sum + highest(question), 0);
    const advanced = questions.slice(3, 5).reduce((sum, question) => sum + highest(question), 0);
    const eligible = basic === 55 && advanced >= 10;

    $('summaryOverview').innerHTML = `
      <section class="summary-tile">
        <h2>自动计分合计</h2><strong class="summary-total">${basic + advanced}<small> / 80 分</small></strong>
        <p>取前五题各自的最高分。2.3 显示击打记录。</p>
      </section>
      <section class="summary-tile ${eligible ? 'eligible' : 'ineligible'}">
        <h2>${eligible ? '可以参加附加挑战' : '不符合附加挑战要求'}</h2>
        <p>基本要求 ${basic} / 55 分，须拿满。发挥 2.1、2.2 合计 ${advanced} / 25 分，须至少 10 分。</p>
      </section>`;
    $('summaryLatest').innerHTML = latestAttempt
      ? `<article class="summary-row latest">
          <div class="summary-row-head"><div>
            <h2><span>${latestQuestion.id}</span>${latestQuestion.title} · 本次结果</h2>
            <p>${latestAttempt.score !== null && latestAttempt.score === latestQuestion.max ? '漂亮，拿下满分！ ' : ''}${latestAttempt.reason}</p>
          </div></div>${attemptStats(latestQuestion, latestAttempt, true)}
        </article>`
      : '';
    $('summaryRows').replaceChildren();
    for (const question of questions) {
      const attempts = attemptList(question);
      const row = document.createElement('article');
      row.className = 'summary-row';
      const status = !attempts.length ? '尚未测评' : question.max === null
        ? '击打记录' : `最高分 ${highest(question)} / ${question.max}`;
      row.innerHTML = `<div class="summary-row-head"><div>
        <h2><span>${question.id}</span>${question.title}</h2>
        <p>${status} · 已用 ${attempts.length} / 3 次</p>
      </div></div>${attemptHistory(question)}`;
      if (attempts.length < MAX_ATTEMPTS) {
        row.querySelector('.summary-row-head').append(control('补测本题', () => openQuestion(question, true)));
      }
      $('summaryRows').append(row);
    }
    show('summary');
  }

  $('enterButton').addEventListener('click', startIntro);
  $('fullscreenButton').addEventListener('click', requestFullscreen);
  document.addEventListener('fullscreenchange', syncFullscreen);
  document.addEventListener('webkitfullscreenchange', syncFullscreen);
  $('extensionButton').addEventListener('click', () => {
    if (stage !== 'locked' || extensionUsed) return;
    extensionUsed = true;
    startStage('practice', 5);
  });
  function clearFormalPassword() {
    formalPassword.value = '';
    formalPassword.removeAttribute('aria-invalid');
    $('formalPasswordError').hidden = true;
  }

  $('formalButton').addEventListener('click', () => {
    if (stage !== 'locked') return;
    clearFormalPassword();
    formalPasswordDialog.showModal();
  });
  $('cancelFormalStart').addEventListener('click', () => formalPasswordDialog.close());
  formalPasswordDialog.addEventListener('close', clearFormalPassword);
  $('formalPasswordForm').addEventListener('submit', event => {
    event.preventDefault();
    if (stage !== 'locked' || !formalPasswordDialog.open) return;
    if (formalPassword.value !== FORMAL_PASSWORD) {
      formalPassword.setAttribute('aria-invalid', 'true');
      $('formalPasswordError').hidden = false;
      formalPassword.select();
      return;
    }
    clearFormalPassword();
    formalPasswordDialog.close();
    startStage('formal', 15);
  });
  $('pickerAction').addEventListener('click', () => {
    if (stage === 'practice') closePractice(false);
    else openSummary();
  });
  $('exitFormalButton').addEventListener('click', () => {
    if (stage === 'formal' && app.dataset.view === 'picker') exitFormalDialog.showModal();
  });
  $('cancelFormalExit').addEventListener('click', () => exitFormalDialog.close());
  $('confirmFormalExit').addEventListener('click', exitFormal);
  $('backToPicker').addEventListener('click', openPicker);
  $('modeList').addEventListener('click', event => {
    const button = event.target.closest('[data-question]');
    if (!button || button.disabled) return;
    openQuestion(questions.find(question => question.id === button.dataset.question));
  });
  $('arenaWidth').addEventListener('input', event => {
    const width = `${event.target.value}%`;
    arena.style.setProperty('--arena-width', width);
    $('widthValue').value = width;
  });
  $('startRunButton').addEventListener('click', startRun);
  $('startSequenceButton').addEventListener('click', startRun);
  for (const control of [sequenceDisplay, sequencePosition]) {
    control.addEventListener('input', () => {
      if (run?.phase === 'ready' && run.question.kind === 'sequence') renderSequence();
    });
  }
  $('endRunButton').addEventListener('click', () => {
    if (!run || run.phase === 'finishing') return;
    if (run.phase === 'running') {
      finishRun('已手动结束本题。', true);
      return;
    }
    const { fromSummary } = run;
    stopRun();
    if (fromSummary) openSummary();
    else openPicker();
  });

  arena.addEventListener('wheel', event => {
    if (run?.phase !== 'running' || run.question.kind !== 'static') return;
    event.preventDefault();
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? arena.clientHeight * .8 : 1;
    scrollStatic(event.deltaY * scale);
  }, { passive: false });
  arena.addEventListener('pointerdown', event => {
    if (run?.phase !== 'running' || event.button !== 0) return;
    // The first touch controls scrolling. Other contacts strike at touchdown,
    // while the tile is still at the position the device aimed at.
    if (run.question.kind !== 'static' || event.pointerType === 'mouse' || drag) {
      event.preventDefault();
      hitLane(event);
      return;
    }
    drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, lastY: event.clientY, moved: false };
    arena.setPointerCapture(event.pointerId);
  });
  arena.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId || run?.phase !== 'running') return;
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 7) return;
    drag.moved = true;
    const delta = event.clientY - drag.lastY;
    drag.lastY = event.clientY;
    scrollStatic(delta);
  });
  arena.addEventListener('pointerup', event => {
    if (!drag || drag.id !== event.pointerId) return;
    const moved = drag.moved || Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) >= 7;
    drag = null;
    if (!moved) hitLane(event);
  });
  for (const name of ['pointercancel', 'lostpointercapture']) {
    arena.addEventListener(name, event => {
      if (drag?.id === event.pointerId) drag = null;
    });
  }
  window.addEventListener('resize', () => {
    if (run && run.question.kind === 'sequence' && run.phase !== 'finishing') renderSequence();
    if (run?.phase === 'running' && run.question.kind === 'static') renderStatic();
  });
  setInterval(updateClock, 200);
  document.addEventListener('visibilitychange', updateClock);
})();
