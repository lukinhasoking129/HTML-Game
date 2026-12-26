// The picture Play Games shows beside the saved game: the hero and the logo. Drawn once.
const W = 640; // the service takes up to 640x320
const H = 320;
let drawn = null;

async function image(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

async function draw() {
  const [hero, logo] = await Promise.all([image('assets/hero.svg'), image('assets/logo.svg')]);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0a1b2c';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(hero, 30, 50, 242, 220);
  ctx.drawImage(logo, 285, 65, 334, 190);
  return canvas.toDataURL('image/png');
}

export function drawCover() {
  drawn ??= draw().catch((err) => {
    drawn = null;
    throw err;
  });
  return drawn;
}
