import { describe, expect, it } from 'vitest';
import { browserErrors } from '../src/driver.js';
import { useBrowser } from '../src/fixture.js';
import { BasePage } from '../src/pages/BasePage.js';
import { HandheldMobilePage } from '../src/pages/MobileFlowPages.js';

const driver = useBrowser({ camera: 'blocked', width: 390, height: 844 });

describe('handheld scanner with blocked camera', () => {
  it('should_show_permission_message_and_keep_simulator_usable_when_camera_is_denied', async () => {
    const page = new BasePage(driver());
    await page.open('?mobile=1');
    await page.waitForText('Omogućite dozvolu za kameru');

    const handheld = new HandheldMobilePage(driver());
    await handheld.pickScenario('0042');
    await handheld.confirmManifest();
    await handheld.confirmPacked();
  });

  it('should_not_raise_uncaught_exceptions_when_camera_is_denied', async () => {
    const page = new BasePage(driver());
    await page.open('?mobile=1');
    await page.waitForText('Omogućite dozvolu za kameru');
    const uncaught = (await browserErrors(driver())).filter(m => /Uncaught/i.test(m));
    expect(uncaught).toEqual([]);
  });
});
