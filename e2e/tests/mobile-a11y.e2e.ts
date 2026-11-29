import { describe, expect, it } from 'vitest';
import { BASE_URL } from '../src/config.js';
import { useBrowser } from '../src/fixture.js';
import { NavbarPage } from '../src/pages/NavbarPage.js';
import { HandheldMobilePage, SlipsPage, TestPhonePage } from '../src/pages/MobileFlowPages.js';
import { PackStationPage } from '../src/pages/PackStationPage.js';

const driver = useBrowser();

describe('E2E-07 test phone page, slips and handheld flow', () => {
  it('should_render_one_qr_code_per_scenario_on_the_test_phone_page', async () => {
    const page = new TestPhonePage(driver());
    await page.open('testphone');
    await driver().wait(async () => (await page.qrCanvasCount()) === 4, 15000);
  });

  it('should_render_both_qr_canvases_when_slips_page_opened', async () => {
    const slips = new SlipsPage(driver());
    await slips.open('slips.html');
    await driver().wait(async () => (await slips.qrCanvasCount()) === 2, 15000);
  });

  it('should_complete_three_stage_flow_when_simulated_on_desktop', async () => {
    await new NavbarPage(driver()).open('?mobile=1');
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
    await pack.waitLoaded();
    await driver().manage().window().setRect({ width: 1440, height: 900 });
  });
});
