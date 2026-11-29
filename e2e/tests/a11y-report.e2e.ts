import AxeBuilder from '@axe-core/webdriverjs';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { useBrowser } from '../src/fixture.js';
import { NavbarPage } from '../src/pages/NavbarPage.js';
import { PackStationPage } from '../src/pages/PackStationPage.js';

const driver = useBrowser();

describe('accessibility in both themes (writes artifacts/a11y-report.json)', () => {
  it('should_have_no_critical_or_serious_axe_violations_in_light_and_dark_themes', async () => {
    const report: Record<string, { id: string; impact: string; help: string; nodes: number; targets: string[] }[]> = {};
    const scan = async (name: string) => {
      // Let colour transitions from a theme change finish, otherwise axe samples blended colours.
      await driver().sleep(600);
      const res = await new AxeBuilder(driver()).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      report[name] = res.violations.map(v => ({ id: v.id, impact: String(v.impact), help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 12).map(n => `${n.target.join(' ')} :: ${(n.any[0]?.message ?? n.failureSummary ?? '').slice(0, 110)}`) }));
    };

    const nav = new NavbarPage(driver());
    const pack = new PackStationPage(driver());
    for (const theme of ['light', 'dark']) {
      await pack.open();
      await driver().executeScript(`localStorage.setItem('boxfit.theme', '${theme}')`);
      await driver().navigate().refresh();
      await pack.waitLoaded();
      await scan(`${theme}/pack-station`);
      await nav.goToFleetAudit();
      await driver().wait(async () => (await driver().findElements({ css: '.recharts-wrapper' })).length > 0, 15000);
      await scan(`${theme}/fleet-audit`);
      await nav.goToCatalog();
      await nav.waitVisible(nav.testId('catalog-tab-boxes'));
      await scan(`${theme}/catalog`);
    }

    const dir = path.resolve(__dirname, '../artifacts');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'a11y-report.json'), JSON.stringify(report, null, 2));
    expect(Object.keys(report)).toHaveLength(6);
    const blocking = Object.entries(report).flatMap(([screen, violations]) =>
      violations.filter(v => v.impact === 'critical' || v.impact === 'serious').map(v => `${screen}: ${v.id} (${v.nodes})`)
    );
    expect(blocking).toEqual([]);
  });
});
