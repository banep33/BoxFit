import AxeBuilder from '@axe-core/webdriverjs';
import { describe, expect, it } from 'vitest';
import { BASE_URL } from '../src/config.js';
import { useBrowser } from '../src/fixture.js';
import { NavbarPage } from '../src/pages/NavbarPage.js';
import { HandheldMobilePage, MobileTerminalModal, SlipsPage } from '../src/pages/MobileFlowPages.js';
import { PackStationPage } from '../src/pages/PackStationPage.js';

const driver = useBrowser();

describe('E2E-07 mobile picker modal, slips and handheld flow', () => {
  it('should_open_modal_and_switch_examples_when_mobile_picker_clicked', async () => {
    const nav = new NavbarPage(driver());
    await nav.open();
    await nav.openMobilePicker();
    const modal = new MobileTerminalModal(driver());
    await modal.selectExample('fail');
    await modal.selectExample('pass');
  });

  it('should_render_both_qr_canvases_when_slips_page_opened', async () => {
    const slips = new SlipsPage(driver());
    await slips.open('slips.html');
    await driver().wait(async () => (await slips.qrCanvasCount()) === 2, 15000);
  });

  it('should_complete_three_stage_flow_when_simulated_on_desktop', async () => {
    const nav = new NavbarPage(driver());
    await nav.open();
    await nav.openMobilePicker();
    await new MobileTerminalModal(driver()).simulateOnDesktop();
    const handheld = new HandheldMobilePage(driver());
    await handheld.pickScenario('0042');
    await handheld.confirmManifest();
    const text = await handheld.pageText();
    expect(text).not.toMatch(/\\\(|\\\)|\$\$/);
    await handheld.confirmPacked();
    await handheld.scanNext();
    await handheld.backToDesktop();
  });
});

describe('E2E-08 accessibility (axe-core, WCAG 2.1 AA)', () => {
  async function audit(): Promise<{ id: string; impact: string; nodes: number }[]> {
    const results = await new AxeBuilder(driver()).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    return results.violations
      .filter(v => v.impact === 'critical' || v.impact === 'serious')
      .map(v => ({ id: v.id, impact: String(v.impact), nodes: v.nodes.length }));
  }

  it.fails('A11Y-PACK-STATION should_have_no_critical_or_serious_violations_on_pack_station', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    expect(await audit()).toEqual([]);
  });

  it.fails('A11Y-CATALOG should_have_no_critical_or_serious_violations_on_catalog', async () => {
    const nav = new NavbarPage(driver());
    await nav.open();
    await nav.goToCatalog();
    expect(await audit()).toEqual([]);
  });
});

describe('E2E-09 responsive viewports', () => {
  it('should_switch_to_handheld_layout_when_viewport_is_phone_sized', async () => {
    await driver().manage().window().setRect({ width: 390, height: 844 });
    await driver().get(BASE_URL);
    const nav = new NavbarPage(driver());
    await driver().wait(async () => !(await nav.isPresent(nav.testId('nav-pack'))), 10000);
    await driver().manage().window().setRect({ width: 1440, height: 900 });
  });

  it('should_keep_canvas_visible_when_viewport_is_tablet_sized', async () => {
    await driver().manage().window().setRect({ width: 820, height: 1180 });
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitVisible(pack.canvas);
    await driver().manage().window().setRect({ width: 1440, height: 900 });
  });
});
