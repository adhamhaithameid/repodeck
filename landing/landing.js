import { patterns, paintPattern } from './patterns/index.mjs';

const PICKS = ['hero/topography', 'hero/hideout', 'hero/hexagons', 'hero/4-point-stars', 'hero/bathroom-floor', 'hero/squares', 'css/scalloped', 'css/interlocking-arcs', 'css/isometric', 'css/dots-grid', 'hero/circuit-board'];
const ground = document.querySelector('.ground');
const swatches = document.querySelector('.swatches');
const nameOf = (id) => patterns.find((pattern) => pattern.id === id).name;

function choose(id) {
  const { image, size } = paintPattern(id, { foreground: '#15202b' });
  ground.style.setProperty('--pattern', image);
  ground.style.setProperty('--size', size);
  ground.style.opacity = id.startsWith('css/') || id === 'hero/topography' ? 0.45 : 0.24;
  for (const button of swatches.children) button.setAttribute('aria-pressed', String(button.dataset.id === id));
}
for (const id of PICKS) {
  const button = document.createElement('button');
  const { image, size } = paintPattern(id, { foreground: '#15202b', scale: 0.6 });
  button.type = 'button';
  button.dataset.id = id;
  button.title = nameOf(id);
  button.setAttribute('aria-label', nameOf(id));
  button.style.setProperty('--tile', image);
  button.style.setProperty('--tile-size', size);
  button.addEventListener('click', () => choose(id));
  swatches.append(button);
}
choose(PICKS[0]);

for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', async () => {
    const label = button.querySelector('span');
    const copied = await navigator.clipboard.writeText(button.dataset.copy).then(() => true, () => false);
    label.textContent = copied ? 'Copied' : 'Select';
    document.querySelector('.live').textContent = copied ? 'Command copied' : 'Copy failed. Select the command by hand.';
    setTimeout(() => { label.textContent = 'Copy'; }, 1600);
  });
}
