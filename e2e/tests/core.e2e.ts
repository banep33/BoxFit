import { By, logging } from 'selenium-webdriver';
import { describe, expect, it } from 'vitest';
import { browserErrors } from '../src/driver.js';
import { useBrowser } from '../src/fixture.js';
import { NavbarPage } from '../src/pages/NavbarPage.js';
import { PackStationPage } from '../src/pages/PackStationPage.js';

const driver = useBrowser();

describe('E2E-01 smoke and console zero-error', () => {
  it('should_render_webgl_canvas_without_console_errors_when_app_loads', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();

    const size = await pack.canvasSize();
    expect(size.width).toBeGreaterThan(0);
    expect(size.height).toBeGreaterThan(0);
    expect(await pack.hasWebGlContext()).toBe(true);
    expect(await browserErrors(driver())).toEqual([]);
  });

  it('should_not_request_missing_static_assets_when_app_loads', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    const failed = (await driver().executeScript(
      'return performance.getEntriesByType("resource").filter(e => e.responseStatus >= 400).map(e => e.name);'
    )) as string[];
    expect(failed).toEqual([]);
  });
});

describe('E2E-02 pack station presets, cart and controls', () => {
  it('should_show_three_presets_and_pass_kpi_when_electronics_preset_selected', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    expect(await pack.presetCount()).toBe(3);

    await pack.selectPreset('preset-electronics');
    await driver().wait(async () => pack.hasPpwrPass(), 15000);
  });

  it('should_update_quantity_and_recalculate_when_plus_and_minus_clicked', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    await pack.selectPreset('preset-electronics');
    await pack.waitLoaded();

    const plus = By.css('[data-testid^="qty-inc-"]');
    const first = await pack.waitVisible(plus);
    const testId = ((await first.getAttribute('data-testid')) ?? '').replace('qty-inc-', '');
    await pack.increaseQuantity(testId);
    await pack.decreaseQuantity(testId);
    await pack.recalculate();
    expect(await pack.hasWebGlContext()).toBe(true);
  });

  it('should_toggle_view_controls_without_errors_when_buttons_clicked', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    await pack.toggleExploded();
    await pack.toggleXRay();
    await pack.resetCamera();
    expect(await browserErrors(driver())).toEqual([]);
  });

  it('should_empty_cart_when_clear_all_clicked', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    await pack.clearCart();
    await pack.waitForText('No items in this order');
  });
});

describe('E2E-03 ppwr violation, rescue and article 24 flow', () => {
  it('should_show_violation_when_bulky_preset_selected', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    await pack.selectPreset('preset-bulky');
    await driver().wait(async () => pack.hasPpwrViolation(), 15000);
  });

  it('should_mark_order_exempt_when_article_24_exception_logged', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    await pack.selectPreset('preset-bulky');
    await pack.logArticle24Exception();
    await driver().wait(async () => pack.hasArticle24Badge(), 15000);
  });

  it('should_keep_article_24_exemption_after_page_refresh', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    await pack.selectPreset('preset-bulky');
    await pack.logArticle24Exception();
    await driver().wait(async () => pack.hasArticle24Badge(), 15000);
    await driver().navigate().refresh();
    await pack.waitLoaded();
    await pack.selectPreset('preset-bulky');
    await driver().wait(async () => pack.hasArticle24Badge(), 15000);
  });

  it('should_reach_compliance_when_rescue_box_added', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    // Whey protein and a yoga kit are not fragile, so only a tailored carton can fix the PPWR violation.
    await pack.selectPreset('preset-electronics');
    await pack.clearCart();
    await pack.openAddSkuTab();
    await pack.click(By.css('[aria-label="Add Whey Protein Isolate 2kg"]'));
    await pack.click(By.css('[aria-label="Add Yoga Resistance Bands Set"]'));
    await pack.addRescueBox();
    await driver().wait(async () => pack.hasPpwrPass(), 20000);
  });
});

describe('E2E-04 multi-box split', () => {
  it('should_split_into_two_parcels_when_heavy_quantity_is_ordered', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    await pack.selectPreset('preset-wellness');
    for (let i = 0; i < 10; i++) await pack.increaseQuantity('prod-whey-protein');
    await driver().wait(async () => (await pack.parcelTabs()) >= 2, 15000);
  });

  it('should_show_parcel_tabs_and_switch_between_them_when_quantity_forces_a_split', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    await pack.selectPreset('preset-wellness');
    for (let i = 0; i < 10; i++) await pack.increaseQuantity('prod-whey-protein');
    await driver().wait(async () => (await pack.parcelTabs()) >= 2, 15000);
    await pack.selectParcel(2);
    expect(await pack.hasWebGlContext()).toBe(true);
  });
});

describe('E2E-09 responsive navigation', () => {
  it('should_expose_desktop_navigation_tabs_when_viewport_is_wide', async () => {
    const nav = new NavbarPage(driver());
    await nav.open();
    await nav.waitVisible(nav.testId('nav-pack'));
    await nav.goToFleetAudit();
    await nav.goToCatalog();
    await nav.goToPackStation();
  });
});

describe('console log type sanity', () => {
  it('should_expose_browser_log_type_in_this_driver', async () => {
    const types = await driver().manage().logs().getAvailableLogTypes();
    expect(types).toContain(logging.Type.BROWSER);
  });
});
