import AxeBuilder from '@axe-core/webdriverjs';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { useBrowser } from '../src/fixture.js';
import { NavbarPage } from '../src/pages/NavbarPage.js';
import { PackStationPage } from '../src/pages/PackStationPage.js';

const driver = useBrowser();

describe('accessibility report (writes artifacts/a11y-report.json)', () => {
  it('should_collect_axe_violations_for_main_screens', async () => {
    const report: Record<string, { id: string; impact: string; help: string; nodes: number }[]> = {};
    const scan = async (name: string) => {
      const res = await new AxeBuilder(driver()).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      report[name] = res.violations.map(v => ({ id: v.id, impact: String(v.impact), help: v.help, nodes: v.nodes.length }));
    };

    const nav = new NavbarPage(driver());
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    await scan('pack-station');
    await nav.goToFleetAudit();
    await scan('fleet-audit');
    await nav.goToCatalog();
    await scan('catalog');

    const dir = path.resolve(__dirname, '../artifacts');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'a11y-report.json'), JSON.stringify(report, null, 2));
    expect(Object.keys(report)).toHaveLength(3);
  });
});
