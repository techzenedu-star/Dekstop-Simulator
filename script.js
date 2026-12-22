(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const el = {
    socket: $('socket'), ups: $('ups'), cpu: $('cpu'), monitor: $('monitor'),
    action: $('actionBtn'), bar: $('progressBar'), pointer: $('pointer'),
    badge: $('badge'), title: $('title'), text: $('text'), tip: $('tip'),
    log: $('log'), toast: $('toast'), upsText: $('upsText'),
  };
  const stepItems = [...document.querySelectorAll('#steps li')];

  // Each stage: which device to press next, and what to teach.
  const STAGES = [
    { device: 'socket', button: 'Press the Socket Board Switch', badge: 'Step 1 of 4',
      title: 'Switch on the socket board',
      text: 'Everything is off. Electricity is waiting inside the wall. Press the switch on the socket board.',
      tip: 'A computer needs electricity. The socket board brings it from the wall to the UPS.' },
    { device: 'ups', button: 'Press the UPS Button', badge: 'Step 2 of 4',
      title: 'Now switch on the UPS',
      text: 'Power has reached the UPS. The UPS will not pass it on until you press its button.',
      tip: 'UPS means Uninterruptible Power Supply. Its battery keeps the computer running for a short time during a power cut.' },
    { device: 'cpu', button: 'Press the CPU Button', badge: 'Step 3 of 4',
      title: 'Now switch on the CPU',
      text: 'The UPS is giving power to the CPU cabinet and the monitor. The monitor shows "No Signal" because the CPU is not yet on.',
      tip: 'People often call the whole cabinet "CPU". The real CPU is a small processor chip inside it, the brain of the computer.' },
    { device: 'cpu', button: 'Shut Down the Computer', badge: 'Success 🎉',
      title: 'The monitor is ON!',
      text: 'Your desktop is ready. To learn the safe way to switch it off, press the CPU button.',
      tip: 'A real monitor also has its own power button. It is usually left on, and the picture appears when the CPU sends a signal.' },
    { device: 'ups', button: 'Switch Off the UPS', badge: 'Shut down 2 of 3',
      title: 'Now switch off the UPS',
      text: 'The computer has shut down safely. Press the UPS button.',
      tip: 'Always shut down the computer first. Cutting power suddenly can damage files.' },
    { device: 'socket', button: 'Switch Off the Socket Board', badge: 'Shut down 3 of 3',
      title: 'Last, switch off the socket board',
      text: 'The UPS is off. Press the wall switch to finish.',
      tip: 'Many people leave this switch on so the UPS battery can charge. Follow your UPS manual.' },
  ];

  let stage = 0;
  let busy = false;
  let run = 0; // changes on reset, so old timers stop
  let soundOn = true;
  let audio = null;
  let hum = null;
  let toastTimer;

  /* ---------- Sound (made in the browser, no audio files) ---------- */
  function ctx() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!soundOn || !AC) return null;
    audio = audio || new AC();
    if (audio.state === 'suspended') audio.resume();
    return audio;
  }
  function beep(freq, duration = 0.12, type = 'sine', delay = 0) {
    const a = ctx();
    if (!a) return;
    const osc = a.createOscillator();
    const gain = a.createGain();
    const t = a.currentTime + delay;
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain).connect(a.destination);
    osc.start(t);
    osc.stop(t + duration);
  }
  function startHum() {
    const a = ctx();
    if (!a || hum) return;
    const buffer = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = a.createBufferSource();
    const filter = a.createBiquadFilter();
    const gain = a.createGain();
    src.buffer = buffer;
    src.loop = true;
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    gain.gain.setValueAtTime(0.001, a.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, a.currentTime + 1.5);
    src.connect(filter).connect(gain).connect(a.destination);
    src.start();
    hum = src;
  }
  function stopHum() {
    if (hum) { hum.stop(); hum = null; }
  }

  /* ---------- Helpers ---------- */
  const led = (id, colour = '') => { $(id).setAttribute('class', 'led ' + colour); };
  const wire = (n, live) => $('wire' + n).classList.toggle('live', live);
  function screen(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('show', s.id === id));
  }
  function log(message) {
    const li = document.createElement('li');
    li.textContent = message;
    el.log.prepend(li);
  }
  function toast(message) {
    el.toast.textContent = message;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2800);
  }
  function explain(badge, title, text, tip) {
    el.badge.textContent = badge;
    el.title.textContent = title;
    el.text.textContent = text;
    el.tip.textContent = '💡 ' + tip;
  }

  // Wait, and throw if the user pressed "Start again" meanwhile.
  function wait(ms) {
    const myRun = run;
    return new Promise((resolve, reject) => {
      setTimeout(() => (myRun === run ? resolve() : reject(new Error('reset'))), ms);
    });
  }
  function progress(ms) {
    el.bar.style.transition = 'none';
    el.bar.style.width = '0';
    void el.bar.offsetWidth; // restart the animation
    el.bar.style.transition = `width ${ms}ms linear`;
    el.bar.style.width = '100%';
  }

  const POINTS = { socket: [160, 372], ups: [325, 482], cpu: [512, 364] };

  function showStage() {
    const s = STAGES[stage];
    explain(s.badge, s.title, s.text, s.tip);
    el.action.textContent = s.button;
    el.action.disabled = false;
    el.bar.style.transition = 'none';
    el.bar.style.width = '0';

    Object.keys(POINTS).forEach((name) => {
      el[name].classList.remove('working');
      el[name].classList.toggle('next', name === s.device);
    });
    const [x, y] = POINTS[s.device];
    el.pointer.style.transform = `translate(${x}px, ${y}px)`;
    el.pointer.classList.remove('hide');

    const current = stage < 3 ? stage : -1;
    stepItems.forEach((li, i) => {
      li.classList.toggle('done', stage === 3 || (stage < 3 && i < stage));
      li.classList.toggle('current', i === current);
    });
  }

  function startWork(device, ms, label) {
    busy = true;
    Object.keys(POINTS).forEach((n) => el[n].classList.remove('next', 'working'));
    el[device].classList.add('working');
    el.pointer.classList.add('hide');
    el.action.disabled = true;
    el.action.textContent = label;
    progress(ms);
  }

  /* ---------- The actions ---------- */
  const ACTIONS = [
    // 0: wall switch on
    async () => {
      startWork('socket', 3200, 'Power is travelling to the UPS...');
      el.socket.classList.add('on');
      led('socketLed', 'red');
      beep(180, 0.08, 'square');
      wire(1, true);
      explain('Please wait', 'Electricity is flowing', 'Watch the yellow line. Power is moving from the socket board to the UPS.', 'Electricity travels through the power cable.');
      log('⚡ Socket board switched on');
      await wait(3200);
      el.upsText.textContent = 'STANDBY';
      led('upsLed', 'amber');
      log('🔌 Power reached the UPS');
    },
    // 1: UPS on
    async () => {
      startWork('ups', 5500, 'UPS is starting...');
      el.ups.classList.add('on');
      beep(880); beep(880, 0.12, 'sine', 0.3);
      led('upsLed', 'amber blink');
      el.upsText.textContent = 'TESTING';
      explain('Please wait', 'UPS is checking itself', 'The UPS tests its battery and makes the voltage steady.', 'A steady voltage protects the computer from sudden ups and downs.');
      log('🔋 UPS button pressed');
      await wait(2500);
      el.upsText.textContent = '230 V';
      led('upsLed', 'green');
      wire(2, true);
      wire(3, true);
      explain('Please wait', 'Power is going out', 'The UPS now sends power to the CPU cabinet and to the monitor.', 'Both the CPU and the monitor are plugged into the UPS.');
      await wait(3000);
      screen('scrNoSignal');
      led('monLed', 'amber');
      beep(1200);
      log('✅ UPS is ready');
    },
    // 2: CPU on, then monitor
    async () => {
      startWork('cpu', 14000, 'Computer is booting...');
      el.cpu.classList.add('on');
      beep(520, 0.1);
      startHum();
      led('cpuLed', 'blue');
      led('hddLed', 'amber blink');
      explain('Please wait', 'CPU is waking up', 'The power supply (SMPS) inside the cabinet feeds the motherboard. Fans start spinning.', 'SMPS changes AC electricity into the low DC voltage that computer parts use.');
      log('🖥️ CPU button pressed');
      await wait(3000);

      stepItems[2].classList.replace('current', 'done');
      stepItems[3].classList.add('current');
      wire(4, true);
      await wait(1500);

      beep(1000, 0.18, 'square');
      screen('scrPost');
      led('monLed', 'green');
      explain('Please wait', 'POST: the self test', 'The BIOS checks the processor, RAM, storage, keyboard and mouse.', 'POST means Power On Self Test. One short beep often means all is well.');
      log('🔍 Self test started');
      const lines = [...document.querySelectorAll('.post')];
      for (const line of lines) {
        await wait(900);
        line.classList.add('show');
      }
      await wait(900);

      screen('scrBoot');
      explain('Please wait', 'Operating System is loading', 'Windows or Linux is copied from the hard disk or SSD into RAM.', 'The Operating System lets you use the computer and run programs.');
      log('💾 Loading the Operating System');
      const bar = $('bootBar');
      const words = ['Starting...', 'Loading files...', 'Loading drivers...', 'Preparing desktop...', 'Almost ready...'];
      for (let i = 0; i < words.length; i++) {
        $('bootText').textContent = words[i];
        bar.setAttribute('width', String(32 * (i + 1)));
        await wait(900);
      }

      screen('scrDesktop');
      led('hddLed');
      [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.4, 'triangle', i * 0.14));
      log('🎉 Monitor is ON. Desktop is ready!');
    },
    // 3: shut down the computer
    async () => {
      startWork('cpu', 4500, 'Shutting down...');
      screen('scrShut');
      led('hddLed', 'amber blink');
      explain('Shut down 1 of 3', 'Closing programs safely', 'The Operating System saves its work and closes before the power goes off.', 'On a real PC use Start, then Power, then Shut down.');
      log('⏻ Shut down started');
      await wait(4500);
      el.cpu.classList.remove('on');
      stopHum();
      led('cpuLed'); led('hddLed'); led('monLed', 'amber');
      wire(4, false);
      screen('scrNoSignal');
      beep(300, 0.25);
      log('🖥️ CPU is off');
    },
    // 4: UPS off
    async () => {
      startWork('ups', 2000, 'UPS is switching off...');
      beep(600); beep(400, 0.2, 'sine', 0.2);
      el.ups.classList.remove('on');
      wire(2, false); wire(3, false);
      screen('');
      led('monLed');
      el.upsText.textContent = 'STANDBY';
      led('upsLed', 'amber');
      await wait(2000);
      log('🔋 UPS is off');
    },
    // 5: wall switch off
    async () => {
      startWork('socket', 1500, 'Switching off...');
      beep(150, 0.08, 'square');
      el.socket.classList.remove('on');
      wire(1, false);
      led('socketLed'); led('upsLed');
      el.upsText.textContent = 'OFF';
      await wait(1500);
      log('🔌 Socket board off. Well done!');
      toast('Well done! You switched the computer on and off correctly. 👏');
    },
  ];

  async function doNext() {
    if (busy) { toast('Please wait, the computer is working... ⏳'); return; }
    try {
      await ACTIONS[stage]();
      stage = (stage + 1) % STAGES.length;
      busy = false;
      showStage();
    } catch (error) {
      if (error.message !== 'reset') throw error;
    }
  }

  function press(name) {
    if (busy) { toast('Please wait, the computer is working... ⏳'); return; }
    if (name === STAGES[stage].device) { doNext(); return; }
    beep(140, 0.2, 'sawtooth');
    const hints = [
      'First switch on the socket board. Without power nothing works.',
      name === 'socket' ? 'The socket is already on. Now press the UPS.' : 'Switch on the UPS first.',
      name === 'monitor' ? 'The monitor needs a signal. Press the CPU button.' : 'Now press the CPU button.',
      name === 'monitor' ? 'The monitor is already ON. 🎉' : 'Shut down the computer first (press the CPU).',
      'Now switch off the UPS.',
      'Now switch off the socket board.',
    ];
    toast(hints[stage]);
  }

  function reset() {
    run++;
    busy = false;
    stage = 0;
    stopHum();
    [el.socket, el.ups, el.cpu].forEach((d) => d.classList.remove('on'));
    [1, 2, 3, 4].forEach((n) => wire(n, false));
    ['socketLed', 'upsLed', 'cpuLed', 'hddLed', 'monLed'].forEach((id) => led(id));
    document.querySelectorAll('.post').forEach((l) => l.classList.remove('show'));
    $('bootBar').setAttribute('width', '0');
    el.upsText.textContent = 'OFF';
    el.log.textContent = '';
    screen('');
    showStage();
  }

  /* ---------- Events ---------- */
  ['socket', 'ups', 'cpu', 'monitor'].forEach((name) => {
    el[name].addEventListener('click', () => press(name));
    el[name].addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) press(name); }
    });
  });
  el.action.addEventListener('click', doNext);
  $('resetBtn').addEventListener('click', reset);
  $('soundBtn').addEventListener('click', (e) => {
    soundOn = !soundOn;
    e.currentTarget.textContent = soundOn ? '🔊 Sound on' : '🔇 Sound off';
    e.currentTarget.setAttribute('aria-pressed', String(soundOn));
    if (!soundOn) stopHum();
    else if (el.cpu.classList.contains('on')) startHum();
  });

  // Clear the self-test lines before every new boot.
  new MutationObserver(() => {
    if (!el.cpu.classList.contains('on')) {
      document.querySelectorAll('.post').forEach((l) => l.classList.remove('show'));
      $('bootBar').setAttribute('width', '0');
    }
  }).observe(el.cpu, { attributes: true, attributeFilter: ['class'] });

  const tick = () => {
    $('clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };
  tick();
  setInterval(tick, 10000);

  showStage();
})();
