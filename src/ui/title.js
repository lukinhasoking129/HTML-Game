// Title screen: name, Play and the other menu buttons, the best records, and the controls hint. The world behind it stays idle.
import { make, button, formatTime } from './dom.js';

let layer = null;

// focusBossRush (URL ?mode=bossrush) puts the focus on Boss Rush instead of Play; nothing starts by itself.
// best = { time, kills } or null; bossRushBest = seconds or null; ichor = number (shown in the corner, if given).
export function mount(root, {
  onPlay,
  onBossRush,
  onUpgrades,
  onAchievements,
  onSettings,
  onCredits,
  focusBossRush = false,
  best = null,
  bossRushBest = null,
  ichor = null,
}) {
  unmount();
  const play = button('ag-btn ag-btn-big', 'Play', onPlay);
  const bossRush = button('ag-btn', 'Boss Rush', onBossRush);
  const upgrades = button('ag-btn ag-btn-small', 'Upgrades', onUpgrades);
  const achievements = button('ag-btn ag-btn-small', 'Achievements', onAchievements);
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
  small.append(upgrades, achievements, settings, credits);
  bottom.append(play, bossRush, small);
  if (best) bottom.append(make('p', 'ag-best', `Best: ${formatTime(best.time)} · ${best.kills.toLocaleString('en-US')} kills`));
  if (bossRushBest != null) bottom.append(make('p', 'ag-best', `Boss Rush best: ${formatTime(bossRushBest)}`));
  bottom.append(make('p', 'ag-hint', 'WASD / Arrows to move · Esc to pause'));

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
