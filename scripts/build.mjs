import { copyFile, mkdir } from 'node:fs/promises';

const publish = new URL('../dist/', import.meta.url);
const files = ['index.html', '_headers', 'robots.txt', 'we-good-icon.png', 'we-good-preview.png'];

await mkdir(publish, { recursive: true });
for (const file of files) {
  await copyFile(new URL(`../${file}`, import.meta.url), new URL(file, publish));
}
