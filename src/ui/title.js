// Title screen: the name, a strip per mode with its record or what unlocks it, the smaller menus and the controls hint.
// The abyss behind it is drawn by src/render/menuscene.js.
import { make, button, formatTime } from './dom.js';
import { playLogoIntro } from './logointro.js';

let layer = null;

const SVG_NS = 'http://www.w3.org/2000/svg';

// Padlock for a locked mode; currentColor follows the button text.
function lockIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/><rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/>';
  return svg;
}

// A record or an unlock hint, over the right end of its mode's strip; the button is described by it for screen readers.
let noteId = 0;
function note(btn, cls, text) {
  const p = make('p', cls, text);
  p.id = `ag-note-${(noteId += 1)}`;
  btn.setAttribute('aria-describedby', p.id);
  return p;
}

const kills = (n) => `${n.toLocaleString('en-US')} kills`;

// focusBossRush (URL ?mode=bossrush) puts the focus on Boss Rush instead of Play; nothing starts by itself.
// best = { time, kills } or null; bossRushBest = seconds or null; ichor = number (shown in the corner, if given).
// endlessUnlocked: false until the first win; endlessBest = { time, bosses } or null.
// hardUnlocked: false until the Boss Rush win; hard = the switch's state (kept by main.js); onHardToggle(next) is told each change;
// hardBest = { time, kills } or null: it takes the place of the normal best while the switch is on.
// animateLogo: the logo flies in, the first time only (src/ui/logointro.js).
// onMood('bossRush' | 'endless' | null): the mode under the pointer or the focus, so the backdrop can react to it.
export function mount(root, {
  onPlay,
  onBossRush,
  onEndless,
  onUpgrades,
  onAchievements,
  onWardrobe,
  onSettings,
  onCredits,
  focusBossRush = false,
  animateLogo = false,
  best = null,
  bossRushBest = null,
  endlessUnlocked = false,
  endlessBest = null,
  hardUnlocked = false,
  hard = false,
  onHardToggle = () => {},
  onMood = () => {},
  hardBest = null,
  ichor = null,
}) {
  unmount();

  // Play and the Hard switch share the first line.
  const playRow = make('div', 'ag-mode ag-mode--play');
  const play = button('ag-strip', 'Play', onPlay);
  const playNote = note(play, 'ag-best', '');
  const showBest = (on) => {
    const record = on ? hardBest : best;
    playNote.textContent = record ? `${on ? 'Hard best' : 'Best'}: ${formatTime(record.time)} · ${kills(record.kills)}` : '';
    playRow.className = `ag-mode ag-mode--play${on ? ' ag-mode--hard' : ''}`;
  };
  playRow.append(play, playNote);
  const hardCol = make('div', 'ag-hard-col');
  let hardBtn;
  if (hardUnlocked) {
    let on = hard;
    const label = () => {
      hardBtn.textContent = on ? 'Hard: On' : 'Hard: Off';
      hardBtn.setAttribute('aria-pressed', String(on));
      showBest(on);
    };
    hardBtn = button('ag-strip ag-hard', '', () => {
      on = !on;
      label();
      onHardToggle(on);
    });
    label();
    hardCol.append(hardBtn);
  } else {
    showBest(false);
    hardBtn = button('ag-strip ag-hard', 'Hard', () => {});
    hardBtn.disabled = true;
    hardBtn.append(lockIcon());
    hardCol.append(hardBtn, note(hardBtn, 'ag-unlock', 'Win Boss Rush to unlock'));
  }
  playRow.append(hardCol);

  const bossRow = make('div', 'ag-mode ag-mode--boss');
  const bossRush = button('ag-strip', 'Boss Rush', onBossRush);
  bossRow.append(bossRush);
  if (bossRushBest != null) bossRow.append(note(bossRush, 'ag-best', `Best: ${formatTime(bossRushBest)}`));

  const endlessRow = make('div', 'ag-mode ag-mode--endless');
  const endless = button('ag-strip', 'Endless', onEndless);
  endlessRow.append(endless);
  if (!endlessUnlocked) {
    endless.disabled = true;
    endless.append(lockIcon());
    endlessRow.append(note(endless, 'ag-unlock', 'Defeat the Matriarch to unlock'));
  } else if (endlessBest) {
    const n = endlessBest.bosses;
    endlessRow.append(note(endless, 'ag-best', `Best: ${formatTime(endlessBest.time)} · ${n} Matriarch${n === 1 ? '' : 's'}`));
  }

  // The last one to leave clears the mood: moving from one strip to the next must not flash the calm scene.
  let mood = null;
  const setMood = (next) => { if (next !== mood) onMood(mood = next); };
  for (const [btn, name] of [[bossRush, 'bossRush'], [endless, 'endless']]) {
    if (btn.disabled) continue;
    for (const type of ['pointerenter', 'focus']) btn.addEventListener(type, () => setMood(name));
    for (const type of ['pointerleave', 'blur']) btn.addEventListener(type, () => { if (mood === name) setMood(null); });
  }

  const modes = make('div', 'ag-modes');
  modes.append(playRow, bossRow, endlessRow);

  const tabs = make('div', 'ag-tabs');
  for (const [label, onClick] of [['Upgrades', onUpgrades], ['Achievements', onAchievements], ['Wardrobe', onWardrobe], ['Settings', onSettings], ['Credits', onCredits]]) {
    tabs.append(button('ag-tab', label, onClick));
  }

  const head = make('div', 'ag-title-head');
  const logo = make('img', 'ag-logo');
  logo.src = 'assets/logo.svg';
  logo.alt = 'Abyss Gazer';
  const heading = make('h1', 'ag-logo-h1');
  heading.append(logo);
  head.append(heading, make('p', 'ag-tagline', 'Survive the abyss. Stare back.'));

  layer = make('div', 'ag-layer ag-title');
  layer.append(head, modes, tabs, make('p', 'ag-hint', 'WASD / Arrows to move · Esc to pause'));
  if (ichor != null) layer.append(make('p', 'ag-title-ichor', `Ichor ${ichor.toLocaleString('en-US')}`));

  root.append(layer);
  if (animateLogo) playLogoIntro(logo);
  (focusBossRush ? bossRush : play).focus();
}

export function unmount() {
  layer?.remove();
  layer = null;
}
