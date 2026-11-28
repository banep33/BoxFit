import { By, WebDriver, WebElement, until } from 'selenium-webdriver';
import { BASE_URL, DEFAULT_WAIT_MS } from '../config.js';

export class BasePage {
  constructor(protected readonly driver: WebDriver) {}

  async open(search = ''): Promise<void> {
    await this.driver.get(`${BASE_URL}/${search}`);
  }

  testId(id: string): By {
    return By.css(`[data-testid="${id}"]`);
  }

  byText(tag: string, text: string): By {
    return By.xpath(`//${tag}[contains(normalize-space(.), ${xpathLiteral(text)})]`);
  }

  async waitVisible(locator: By, timeout = DEFAULT_WAIT_MS): Promise<WebElement> {
    const el = await this.driver.wait(until.elementLocated(locator), timeout);
    await this.driver.wait(until.elementIsVisible(el), timeout);
    return el;
  }

  async click(locator: By): Promise<void> {
    const el = await this.waitVisible(locator);
    await this.driver.wait(until.elementIsEnabled(el), DEFAULT_WAIT_MS);
    await this.driver.executeScript('arguments[0].scrollIntoView({block:"center"})', el);
    // A running View Transition briefly covers the page with a pseudo-element that swallows clicks.
    await this.driver.wait(async () => {
      try {
        await el.click();
        return true;
      } catch (error) {
        if (error instanceof Error && error.name === 'ElementClickInterceptedError') return false;
        throw error;
      }
    }, DEFAULT_WAIT_MS);
  }

  async clickText(tag: string, text: string): Promise<void> {
    await this.click(this.byText(tag, text));
  }

  async textOf(locator: By): Promise<string> {
    return (await this.waitVisible(locator)).getText();
  }

  async waitForText(text: string, timeout = DEFAULT_WAIT_MS): Promise<void> {
    await this.driver.wait(until.elementLocated(By.xpath(`//*[contains(normalize-space(text()), ${xpathLiteral(text)})]`)), timeout);
  }

  async isPresent(locator: By): Promise<boolean> {
    return (await this.driver.findElements(locator)).length > 0;
  }

  async acceptAlert(): Promise<string> {
    const alert = await this.driver.wait(until.alertIsPresent(), DEFAULT_WAIT_MS);
    const text = await alert.getText();
    await alert.accept();
    return text;
  }

  async dismissAlert(): Promise<string> {
    const alert = await this.driver.wait(until.alertIsPresent(), DEFAULT_WAIT_MS);
    const text = await alert.getText();
    await alert.dismiss();
    return text;
  }
}

export function xpathLiteral(value: string): string {
  if (!value.includes("'")) return `'${value}'`;
  return `concat('${value.split("'").join(`', "'", '`)}')`;
}
