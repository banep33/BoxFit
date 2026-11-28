import { By } from 'selenium-webdriver';
import { BasePage } from './BasePage.js';

export class MobileTerminalModal extends BasePage {
  async selectExample(kind: 'pass' | 'fail'): Promise<void> {
    await this.clickText('button', kind === 'pass' ? 'Primer 1' : 'Primer 2');
  }

  async simulateOnDesktop(): Promise<void> {
    await this.clickText('button', 'Simuliraj na Računaru');
  }

  async openSlipsInNewTab(): Promise<void> {
    await this.clickText('button', 'otpremnic');
  }
}

export class SlipsPage extends BasePage {
  async qrCanvasCount(): Promise<number> {
    return (await this.driver.findElements(By.css('#qr-pass, #qr-fail'))).length;
  }
}

export class HandheldMobilePage extends BasePage {
  async pickScenario(orderNo: string): Promise<void> {
    await this.clickText('button', `#ORD-${orderNo}`);
  }

  async confirmManifest(): Promise<void> {
    await this.clickText('button', 'Potvrdi & Izaberi Najbolju Kutiju');
  }

  async confirmPacked(): Promise<void> {
    await this.clickText('button', 'Potvrdi: Spakovano po 3D Uputstvu');
  }

  async scanNext(): Promise<void> {
    await this.clickText('button', 'Skeniraj Sledeću Otpremnicu');
  }

  async backToDesktop(): Promise<void> {
    await this.clickText('button', 'Desktop');
  }

  async pageText(): Promise<string> {
    return (await this.driver.findElement(By.css('body'))).getText();
  }
}
