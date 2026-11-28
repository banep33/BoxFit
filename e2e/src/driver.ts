import { Builder, WebDriver, logging } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import fs from 'node:fs';
import path from 'node:path';

export type CameraProfile = 'fake' | 'blocked';

export interface DriverOptions {
  width?: number;
  height?: number;
  camera?: CameraProfile;
}

export async function createDriver(opts: DriverOptions = {}): Promise<WebDriver> {
  const { width = 1440, height = 900, camera = 'fake' } = opts;
  const options = new chrome.Options();
  options.addArguments(
    '--headless=new',
    '--ignore-certificate-errors',
    '--enable-webgl',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    `--window-size=${width},${height}`
  );
  if (camera === 'fake') {
    options.addArguments('--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream');
  } else {
    options.addArguments('--deny-permission-prompts');
  }
  options.setAcceptInsecureCerts(true);

  const prefs = new logging.Preferences();
  prefs.setLevel(logging.Type.BROWSER, logging.Level.ALL);
  prefs.setLevel(logging.Type.PERFORMANCE, logging.Level.ALL);
  options.setLoggingPrefs(prefs);

  return new Builder().forBrowser('chrome').setChromeOptions(options).build();
}

export async function browserErrors(driver: WebDriver): Promise<string[]> {
  const entries = await driver.manage().logs().get(logging.Type.BROWSER);
  return entries.filter(e => e.level.value >= logging.Level.SEVERE.value).map(e => e.message);
}

export async function saveFailureArtifacts(driver: WebDriver, testName: string): Promise<void> {
  const dir = path.resolve(__dirname, '../artifacts');
  fs.mkdirSync(dir, { recursive: true });
  const safe = testName.replace(/[^a-z0-9]+/gi, '_').slice(0, 80);
  try {
    fs.writeFileSync(path.join(dir, `${safe}.png`), await driver.takeScreenshot(), 'base64');
    const logs = await browserErrors(driver);
    fs.writeFileSync(path.join(dir, `${safe}.console.txt`), logs.join('\n'));
  } catch {
    // driver already gone; nothing to capture
  }
}
