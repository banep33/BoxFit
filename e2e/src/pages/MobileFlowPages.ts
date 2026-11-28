import { By } from 'selenium-webdriver';
import { BasePage } from './BasePage.js';

export class MobileTerminalModal extends BasePage {
  async selectExample(kind: 'pass' | 'fail'): Promise<void> {
    await this.click(this.testId(kind === 'pass' ? 'scenario-pass' : 'scenario-violation'));
  }

  async simulateOnDesktop(): Promise<void> {
    await this.click(this.testId('simulate-on-desktop'));
  }

  async openSlipsInNewTab(): Promise<void> {
    await this.click(this.testId('open-slips'));
  }
}

export class SlipsPage extends BasePage {
  async qrCanvasCount(): Promise<number> {
    return (await this.driver.findElements(By.css('#qr-pass, #qr-fail'))).length;
  }
}

export class HandheldMobilePage extends BasePage {
  async pickScenario(orderNo: string): Promise<void> {
    await this.click(this.testId(`handheld-scenario-${orderNo}`));
  }

  async confirmManifest(): Promise<void> {
    await this.click(this.testId('handheld-confirm-manifest'));
  }

  async confirmPacked(): Promise<void> {
    await this.click(this.testId('handheld-confirm-packed'));
  }

  async scanNext(): Promise<void> {
    await this.click(this.testId('handheld-scan-next'));
  }

  async backToDesktop(): Promise<void> {
    await this.click(this.testId('handheld-exit'));
  }

  async pageText(): Promise<string> {
    return (await this.driver.findElement(By.css('body'))).getText();
  }
}
