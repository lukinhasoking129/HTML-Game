// Title screen: name, Play and the other menu buttons, the best records, and the controls hint. The world behind it stays idle.
import { make, button, formatTime } from './dom.js';

let layer = null;

const SVG_NS = 'http://www.w3.org/2000/svg';

// Padlock for the locked Endless button; currentColor follows the button text.
function lockIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/><rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/>';
  return svg;
}

// focusBossRush (URL ?mode=bossrush) puts the focus on Boss Rush instead of Play; nothing starts by itself.
// best = { time, kills } or null; bossRushBest = seconds or null; ichor = number (shown in the corner, if given).
// endlessUnlocked: false until the first win; endlessBest = { time, bosses } or null.
// hardUnlocked: false until the Boss Rush win; hard = the switch's state (kept by main.js); onHardToggle(next) is told each change;
// hardBest = { time, kills } or null.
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
  best = null,
  bossRushBest = null,
  endlessUnlocked = false,
  endlessBest = null,
  hardUnlocked = false,
  hard = false,
  onHardToggle = () => {},
  hardBest = null,
  ichor = null,
}) {
  unmount();
  const play = button('ag-btn ag-btn-big', 'Play', onPlay);
  const hardCol = make('div', 'ag-mode');
  let hardBtn;
  if (hardUnlocked) {
    let on = hard;
    hardBtn = button('ag-btn ag-hard', '', () => {
      on = !on;
      hardBtn.textContent = on ? 'Hard: On' : 'Hard: Off';
      hardBtn.setAttribute('aria-pressed', String(on));
      onHardToggle(on);
    });
    hardBtn.textContent = on ? 'Hard: On' : 'Hard: Off';
    hardBtn.setAttribute('aria-pressed', String(on));
    hardCol.append(hardBtn);
  } else {
    hardBtn = button('ag-btn ag-hard', 'Hard', () => {});
    hardBtn.disabled = true;
    hardBtn.append(lockIcon());
    hardCol.append(hardBtn, make('p', 'ag-unlock', 'Hard: beat the Matriarch in Boss Rush to unlock'));
  }
  const bossRush = button('ag-btn', 'Boss Rush', onBossRush);
  const endless = button('ag-btn', 'Endless', onEndless);
  const upgrades = button('ag-btn ag-btn-small', 'Upgrades', onUpgrades);
  const achievements = button('ag-btn ag-btn-small', 'Achievements', onAchievements);
  const wardrobe = button('ag-btn ag-btn-small', 'Wardrobe', onWardrobe);
  const settings = button('ag-btn ag-btn-small', 'Settings', onSettings);
  const credits = button('ag-btn ag-btn-small', 'Credits', onCredits);

  const top = make('div', 'ag-title-top');
  const logo = make('img', 'ag-logo');
  logo.src = 'assets/logo.svg';
  logo.alt = 'Abyss Gazer';
  const heading = make('h1', 'ag-logo-h1');
  heading.append(logo);
  top.append(
    heading,
    make('p', 'ag-tagline', 'Survive the abyss. Stare back.'),
  );
  const bottom = make('div', 'ag-title-bottom');
  const small = make('div', 'ag-title-row'); // the four small buttons side by side keep the menu short
  small.append(upgrades, achievements, wardrobe, settings, credits);
  const modes = make('div', 'ag-title-row ag-title-modes'); // Boss Rush and Endless share a line
  const endlessCol = make('div', 'ag-mode');
  endlessCol.append(endless);
  if (!endlessUnlocked) {
    endless.disabled = true;
    endless.append(lockIcon());
    endlessCol.append(make('p', 'ag-unlock', 'Endless: defeat the Matriarch to unlock'));
  }
  modes.append(bossRush, endlessCol);
  const playRow = make('div', 'ag-title-row ag-title-play'); // Play and the Hard switch share a line
  playRow.append(play, hardCol);
  bottom.append(playRow, modes, small);
  const bests = make('div', 'ag-bests'); // two records per line where they fit, so the menu stays on screen
  if (best) bests.append(make('p', 'ag-best', `Best: ${formatTime(best.time)} · ${best.kills.toLocaleString('en-US')} kills`));
  if (hardBest) bests.append(make('p', 'ag-best', `Hard best: ${formatTime(hardBest.time)} · ${hardBest.kills.toLocaleString('en-US')} kills`));
  if (bossRushBest != null) bests.append(make('p', 'ag-best', `Boss Rush best: ${formatTime(bossRushBest)}`));
  if (endlessBest) {
    const n = endlessBest.bosses;
    bests.append(make('p', 'ag-best', `Endless best: ${formatTime(endlessBest.time)} · ${n} Matriarch${n === 1 ? '' : 's'}`));
  }
  bottom.append(bests, make('p', 'ag-hint', 'WASD / Arrows to move · Esc to pause'));

  layer = make('div', 'ag-layer ag-title');
  layer.append(top, make('div'), bottom); // the empty middle row keeps the hero visible
  if (ichor != null) layer.append(make('p', 'ag-title-ichor', `Ichor ${ichor.toLocaleString('en-US')}`));

  root.append(layer);
  (focusBossRush ? bossRush : play).focus();
}

export function unmount() {
  layer?.remove();
  layer = null;
}
