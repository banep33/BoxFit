import { By, Key, WebDriver } from 'selenium-webdriver';
import { describe, expect, it } from 'vitest';
import { useBrowser } from '../src/fixture.js';
import { NavbarPage } from '../src/pages/NavbarPage.js';
import { PackStationPage } from '../src/pages/PackStationPage.js';

const driver = useBrowser();

// React.StrictMode double-mounts the first canvas in dev, which leaves exactly one context unreleased.
// Measured with 10, 30 and 90 camera resets: the count stayed at 1, so growth would show as > 1.
const MAX_STRICT_MODE_LEAKS = 1;

const INSTRUMENT = `
  window.__gl = [];
  window.__audio = [];
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const ctx = origGetContext.call(this, type, ...rest);
    if (ctx && /webgl/.test(String(type)) && !window.__gl.some(e => e.canvas === this)) {
      window.__gl.push({ canvas: this, ctx });
    }
    return ctx;
  };
  const OrigAudio = window.AudioContext;
  if (OrigAudio) {
    window.AudioContext = class extends OrigAudio {
      constructor(...args) {
        super(...args);
        window.__audio.push(this);
      }
    };
  }
`;

async function instrument(): Promise<void> {
  const cdp = driver() as WebDriver & {
    sendDevToolsCommand(cmd: string, params: object): Promise<void>;
  };
  await cdp.sendDevToolsCommand('Page.addScriptToEvaluateOnNewDocument', { source: INSTRUMENT });
}

describe('runtime resource leaks', () => {
  it('should_not_grow_leaked_webgl_contexts_when_camera_is_reset_repeatedly', async () => {
    await instrument();
    const read = async () =>
      (await driver().executeScript(`
        const all = window.__gl;
        return {
          created: all.length,
          attached: all.filter(e => e.canvas.isConnected).length,
          leaked: all.filter(e => !e.canvas.isConnected && !e.ctx.isContextLost()).length
        };
      `)) as { created: number; attached: number; leaked: number };

    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();

    for (let i = 0; i < 30; i++) await pack.resetCamera();
    const nav = new NavbarPage(driver());
    for (let i = 0; i < 5; i++) {
      await nav.goToFleetAudit();
      await nav.goToPackStation();
    }
    await pack.waitVisible(pack.canvas);

    let stats = await read();
    try {
      await driver().wait(async () => {
        stats = await read();
        return stats.leaked <= MAX_STRICT_MODE_LEAKS;
      }, 3000);
    } catch {
      stats = await read();
    }

    expect(stats.created).toBeGreaterThan(5);
    expect(stats.attached).toBeLessThanOrEqual(1);
    expect(stats.leaked).toBeLessThanOrEqual(MAX_STRICT_MODE_LEAKS);
  });

  it.fails('PERF-AUDIOCTX should_close_audio_contexts_when_scan_beep_played_repeatedly', async () => {
    await instrument();
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    for (let i = 0; i < 25; i++) await pack.click(pack.testId('scan-order'));

    const stats = (await driver().executeScript(`
      return { created: window.__audio.length, open: window.__audio.filter(c => c.state !== 'closed').length };
    `)) as { created: number; open: number };

    expect(stats.created).toBeGreaterThanOrEqual(25);
    expect(stats.open).toBeLessThanOrEqual(1);
  });
});

describe('rapid quantity clicks (race conditions)', () => {
  it('should_show_pack_result_matching_cart_when_plus_is_clicked_fifteen_times_quickly', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    await pack.selectPreset('preset-electronics');
    const plus = await pack.waitVisible(By.css('[data-testid^="qty-inc-"]'));
    await driver().executeScript(
      'for (let i = 0; i < 15; i++) arguments[0].click();',
      plus
    );

    const read = async () =>
      (await driver().executeScript(`
        const cart = [...document.querySelectorAll('button')].find(b => /Order Cart \\((\\d+)\\)/.test(b.textContent));
        const seq = [...document.querySelectorAll('*')].find(e => e.children.length === 0 && /PACKING SEQUENCE \\((\\d+)\\)/i.test(e.textContent || ''));
        const num = (el, re) => (el ? Number((el.textContent.match(re) || [])[1]) : NaN);
        return { cart: num(cart, /Order Cart \\((\\d+)\\)/), seq: num(seq, /\\((\\d+)\\)/) };
      `)) as { cart: number; seq: number };

    await driver().wait(async () => {
      const r = await read();
      return Number.isFinite(r.cart) && r.seq === r.cart;
    }, 15000);
  });
});

describe('keyboard and focus (WCAG 2.1.1, 2.4.3)', () => {
  it('should_move_focus_to_interactive_elements_when_tab_is_pressed_on_load', async () => {
    const pack = new PackStationPage(driver());
    await pack.open();
    await pack.waitLoaded();
    await driver().findElement(By.css('body')).sendKeys(Key.TAB);
    const tag = (await driver().executeScript('return document.activeElement.tagName')) as string;
    expect(['BUTTON', 'A', 'INPUT', 'SELECT']).toContain(tag);
  });

  async function openSkuModal(): Promise<void> {
    const nav = new NavbarPage(driver());
    await nav.open();
    await nav.goToCatalog();
    await nav.clickText('button', 'Add New SKU');
    await nav.waitVisible(By.css('form'));
  }

  it.fails('A11Y-MODAL-ROLE should_expose_role_dialog_and_aria_modal_when_product_modal_is_open', async () => {
    await openSkuModal();
    const dialogs = await driver().findElements(By.css('[role="dialog"][aria-modal="true"]'));
    expect(dialogs.length).toBe(1);
  });

  it.fails('A11Y-MODAL-ESCAPE should_close_product_modal_when_escape_is_pressed', async () => {
    await openSkuModal();
    await driver().actions().sendKeys(Key.ESCAPE).perform();
    const stillOpen = await driver().findElements(By.css('form'));
    expect(stillOpen.length).toBe(0);
  });

  it.fails('A11Y-MODAL-TRAP should_keep_focus_inside_product_modal_when_tab_is_pressed_repeatedly', async () => {
    await openSkuModal();
    const outside: boolean[] = [];
    for (let i = 0; i < 40; i++) {
      await driver().actions().sendKeys(Key.TAB).perform();
      outside.push(
        (await driver().executeScript(`
          const form = document.querySelector('form');
          return !!form && !form.contains(document.activeElement);
        `)) as boolean
      );
    }
    expect(outside.some(Boolean)).toBe(false);
  });
});
