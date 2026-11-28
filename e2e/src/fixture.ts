import { WebDriver } from 'selenium-webdriver';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import { resetDemoData } from './api.js';
import { DriverOptions, createDriver, saveFailureArtifacts } from './driver.js';

export function useBrowser(options: DriverOptions = {}): () => WebDriver {
  let driver: WebDriver;

  beforeAll(async () => {
    driver = await createDriver(options);
  });

  beforeEach(async () => {
    await resetDemoData();
  });

  afterEach(async ctx => {
    if (ctx.task.result?.state === 'fail') {
      await saveFailureArtifacts(driver, ctx.task.name);
    }
  });

  afterAll(async () => {
    await driver?.quit();
  });

  return () => driver;
}
