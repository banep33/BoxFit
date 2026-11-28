import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { useBrowser } from '../src/fixture.js';
import { NavbarPage } from '../src/pages/NavbarPage.js';
import { PackStationPage } from '../src/pages/PackStationPage.js';

const driver = useBrowser();
const outDir = path.resolve(__dirname, '../artifacts/screens');

async function shot(name: string): Promise<void> {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, `${name}.png`), await driver().takeScreenshot(), 'base64');
}

describe('visual capture (writes artifacts/screens, for design review)', () => {
  it('should_capture_main_screens_in_light_and_dark_themes', async () => {
    const nav = new NavbarPage(driver());
    const pack = new PackStationPage(driver());
    for (const theme of ['light', 'dark']) {
      await nav.open();
      await driver().executeScript(`localStorage.setItem('boxfit.theme', '${theme}')`);
      await driver().navigate().refresh();
      await pack.waitLoaded();
      await shot(`${theme}-pack`);
      await nav.goToFleetAudit();
      await driver().wait(async () => (await driver().findElements({ css: '.recharts-wrapper' })).length > 0, 15000);
      await shot(`${theme}-audit`);
      await nav.goToCatalog();
      await nav.waitVisible(nav.testId('nav-catalog'));
      await shot(`${theme}-catalog`);
    }
    expect(fs.existsSync(path.join(outDir, 'dark-pack.png'))).toBe(true);
  });
});
