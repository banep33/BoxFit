import { By, Key } from 'selenium-webdriver';
import { describe, expect, it } from 'vitest';
import { API_URL, BASE_URL } from '../src/config.js';
import { useBrowser } from '../src/fixture.js';
import { CatalogPage } from '../src/pages/CatalogPage.js';
import { NavbarPage } from '../src/pages/NavbarPage.js';
import { PackStationPage } from '../src/pages/PackStationPage.js';

const driver = useBrowser();

const dataTheme = async () =>
  (await driver().executeScript('return document.documentElement.dataset.theme')) as string;

describe('theme', () => {
  it('should_switch_theme_and_keep_it_after_reload_when_toggle_is_clicked', async () => {
    const nav = new NavbarPage(driver());
    await nav.open();
    await driver().executeScript("localStorage.setItem('boxfit.theme', 'light')");
    await driver().navigate().refresh();
    await nav.waitVisible(nav.testId('theme-toggle'));
    expect(await dataTheme()).toBe('light');

    await nav.click(nav.testId('theme-toggle'));
    await driver().wait(async () => (await dataTheme()) === 'dark', 5000);

    await driver().navigate().refresh();
    await nav.waitVisible(nav.testId('theme-toggle'));
    expect(await dataTheme()).toBe('dark');
  });
});

describe('command menu and shortcuts', () => {
  it('should_open_with_ctrl_k_filter_and_run_the_selected_command', async () => {
    const nav = new NavbarPage(driver());
    await nav.open();
    await nav.waitVisible(nav.testId('nav-pack'));
    await driver().actions().keyDown(Key.CONTROL).sendKeys('k').keyUp(Key.CONTROL).perform();
    const menu = await nav.waitVisible(nav.testId('command-menu'));
    await menu.findElement(By.css('input')).sendKeys('audit');
    await driver().actions().sendKeys(Key.ENTER).perform();
    await driver().wait(async () => (await driver().findElements(By.css('[data-testid="run-demo-audit"]'))).length > 0, 10000);
  });

  it('should_close_command_menu_when_escape_is_pressed', async () => {
    const nav = new NavbarPage(driver());
    await nav.open();
    await nav.click(nav.testId('open-command-menu'));
    await nav.waitVisible(nav.testId('command-menu'));
    await driver().actions().sendKeys(Key.ESCAPE).perform();
    await driver().wait(async () => (await driver().findElements(By.css('[data-testid="command-menu"]'))).length === 0, 5000);
  });

  it('should_navigate_with_alt_number_shortcuts', async () => {
    const nav = new NavbarPage(driver());
    await nav.open();
    await nav.waitVisible(nav.testId('nav-pack'));
    await driver().actions().keyDown(Key.ALT).sendKeys('3').keyUp(Key.ALT).perform();
    await nav.waitVisible(nav.testId('catalog-tab-products'));
  });
});

describe('undoable delete', () => {
  it('should_restore_the_row_and_keep_it_on_the_server_when_undo_is_clicked', async () => {
    const nav = new NavbarPage(driver());
    await nav.open();
    await nav.goToCatalog();
    const catalog = new CatalogPage(driver());
    await catalog.waitVisible(By.css('tbody tr'));
    const before = await catalog.rowCount();
    await catalog.click(By.css('tbody tr:first-child button[aria-label^="Delete"]'));
    await driver().wait(async () => (await catalog.rowCount()) === before - 1, 5000, 'row should disappear after delete');

    await catalog.clickText('button', 'Undo');
    await driver().wait(async () => (await catalog.rowCount()) === before, 5000, 'row should return after undo');

    const { products } = (await (await fetch(`${API_URL}/api/catalog`)).json()) as { products: unknown[] };
    expect(products.length).toBe(before);
  });
});

describe('privacy', () => {
  it('should_load_every_resource_from_the_same_origin_when_pack_station_opens', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    const foreign = (await driver().executeScript(`
      return performance.getEntriesByType('resource').map(e => e.name).filter(n => new URL(n).origin !== location.origin);
    `)) as string[];
    expect(foreign).toEqual([]);
  });

  it('should_serve_the_privacy_page_with_the_no_cookies_statement', async () => {
    await driver().get(`${BASE_URL}/privacy.html`);
    const text = await driver().findElement(By.css('body')).getText();
    expect(text).toMatch(/does not set cookies/i);
  });

  it('should_not_set_any_cookie_when_the_app_is_used', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    expect(await driver().manage().getCookies()).toEqual([]);
  });
});
