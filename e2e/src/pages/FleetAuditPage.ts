import { By } from 'selenium-webdriver';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BasePage } from './BasePage.js';

export class FleetAuditPage extends BasePage {
  /** The audit runs on its own when the page opens, so this only waits for its charts. */
  async waitForAudit(): Promise<void> {
    await this.waitVisible(By.css('.recharts-wrapper'));
  }

  async chartCount(): Promise<number> {
    return (await this.driver.findElements(By.css('.recharts-wrapper svg'))).length;
  }

  async waitInitialAudit(): Promise<void> {
    await this.waitVisible(By.css('.recharts-wrapper'));
  }

  async uploadCsv(content: string): Promise<void> {
    const file = path.join(os.tmpdir(), `boxfit-e2e-${Date.now()}.csv`);
    fs.writeFileSync(file, content);
    const input = await this.driver.findElement(By.css('input[type="file"]'));
    await input.sendKeys(file);
  }

  async filterViolationsOnly(): Promise<void> {
    await this.click(this.testId('filter-violations'));
  }

  async filterOrderId(text: string): Promise<void> {
    const input = await this.waitVisible(this.testId('filter-order-id'));
    await input.clear();
    await input.sendKeys(text);
  }

  async inspectFirstOrder(): Promise<void> {
    await this.click(this.testId('inspect-order'));
  }

  async addRecommendedBox(): Promise<void> {
    await this.click(this.testId('add-recommended-box'));
  }
}
