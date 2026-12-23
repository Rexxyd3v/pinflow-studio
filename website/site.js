const $ = selector => document.querySelector(selector);
const menu = $('#menu');
const navigation = $('#navigation');

// Direct download links stay usable when GitHub's metadata API is rate-limited.
async function displayRelease() {
  try {
    const response = await fetch('https://api.github.com/repos/Rexxyd3v/pinflow-studio/releases/latest', {
      credentials: 'omit', referrerPolicy: 'no-referrer'
    });
    if (!response.ok) return;
    const {tag_name, assets} = await response.json();
    const download = assets.find(asset => asset.name === 'PinFlow-Studio-Setup.exe');
    if (!download || !/^v\d+\.\d+\.\d+$/.test(tag_name)) return;
    $('#release-text').textContent = tag_name + ' available';
    $('#size').textContent = Math.round(download.size / 1048576) + ' MiB';
  } catch {
    // Keep the static release label when offline.
  }
}
displayRelease();

function expandMenu(open) {
  navigation.classList.toggle('open', open);
  menu.setAttribute('aria-expanded', String(open));
}
menu.addEventListener('click', () => expandMenu(!navigation.classList.contains('open')));
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) expandMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && navigation.classList.contains('open')) {
    expandMenu(false);
    menu.focus();
  }
});

const sections = [...document.querySelectorAll('main section')];
function currentSection() {
  const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
  const active = atEnd ? sections.at(-1) : sections.findLast(section => section.getBoundingClientRect().top <= 130);
  if (!active || navigation.querySelector('[aria-current]')?.hash === '#' + active.id) return;
  for (const link of navigation.querySelectorAll('a')) {
    if (link.hash === '#' + active.id) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('scroll', currentSection, {passive:true});
window.addEventListener('resize', currentSection);
currentSection();

// The demo follows the three outputs in the pictured traffic light circuit.
const demo = $('#demo');
const phases = [['red', 'Red', 2400], ['green', 'Green', 2400], ['amber', 'Amber', 1200]];
let timer;
function illuminate(index) {
  const [color, name, ms] = phases[index];
  for (const bulb of document.querySelectorAll('.bulb')) {
    bulb.classList.toggle('lit', bulb.classList.contains(color));
  }
  $('.traffic').textContent = name + ' LED on';
  timer = setTimeout(() => illuminate((index + 1) % phases.length), ms);
}
function toggleDemo(running) {
  clearTimeout(timer);
  demo.setAttribute('aria-pressed', String(running));
  demo.querySelector('span').textContent = running ? 'Stop demo' : 'Run demo';
  demo.querySelector('use').setAttribute('href', running ? '#stop' : '#play');
  if (running) illuminate(0);
  else {
    $('.traffic').textContent = 'LED circuit';
    $('.bulb.lit')?.classList.remove('lit');
  }
}
demo.addEventListener('click', () => toggleDemo(demo.getAttribute('aria-pressed') !== 'true'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) toggleDemo(false);
});

const circuits = [
  ['circuit-3d-dark', 'The four-wheel robot in the 3D circuit workspace', $('#description').textContent],
  ['circuit-3d-light', 'Yellow four-axis robot arm with a powered breadboard circuit', 'Control a four-axis robot arm and pick up boxes with its gripper.'],
  ['rover', 'ESP32-CAM on a two-wheel rover', 'Mount an ESP32-CAM on a rover and capture the scene from its point of view.'],
  ['lcd-circuit', 'An Arduino Uno connected to a character LCD', 'Connect an I²C display to an Arduino Uno and send text to the screen.']
];
const workspaces = [
  circuits,
  [['blocks', 'PinFlow visual programming editor', 'Build your sketch with blocks and see how the program fits together.']],
  [['code', 'Arduino C++ editor', 'Edit Arduino C++, compile the sketch, and upload it to a connected board.']]
];
const tabs = [...document.querySelectorAll('[role="tab"]')];
const shot = $('#shot');
const screenshotRoot = shot.src.slice(0, shot.src.lastIndexOf('/') + 1);
let circuit = 0;
function show(index) {
  tabs.forEach((tab, i) => {
    tab.setAttribute('aria-selected', String(i === index));
    tab.tabIndex = i === index ? 0 : -1;
  });
  $('#view').setAttribute('aria-labelledby', tabs[index].id);
  const [file, alt, description] = workspaces[index][index === 0 ? circuit : 0];
  shot.src = screenshotRoot + file + '.png';
  shot.alt = alt;
  $('#description').textContent = description;
  $('#examples').hidden = index !== 0;
  $('#counter').textContent = (circuit + 1) + ' / ' + circuits.length;
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => show(i));
  tab.addEventListener('keydown', event => {
    const move = {ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabs.length - 1}[event.key];
    if (move === undefined) return;
    event.preventDefault();
    const index = (move + tabs.length) % tabs.length;
    show(index);
    tabs[index].focus();
  });
});
for (const [id, step] of [['previous', -1], ['next', 1]]) {
  $('#' + id).addEventListener('click', () => {
    circuit = (circuit + step + circuits.length) % circuits.length;
    show(0);
  });
}
const dialog = $('dialog');
$('#zoom').addEventListener('click', () => {
  const image = dialog.querySelector('img');
  image.src = shot.src;
  image.alt = shot.alt;
  dialog.showModal();
});
$('#close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
});
