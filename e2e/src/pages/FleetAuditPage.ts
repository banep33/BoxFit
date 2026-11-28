import { By } from 'selenium-webdriver';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BasePage } from './BasePage.js';

export class FleetAuditPage extends BasePage {
  async runDemoAudit(): Promise<void> {
    await this.clickText('button', 'Run Demo Audit');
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
    await this.clickText('label', 'Show PPWR Violations Only');
  }

  async filterOrderId(text: string): Promise<void> {
    const input = await this.waitVisible(By.css('input[placeholder="Filter order ID..."]'));
    await input.clear();
    await input.sendKeys(text);
  }

  async inspectFirstOrder(): Promise<void> {
    await this.clickText('button', 'Inspect 3D');
  }

  async addRecommendedBox(): Promise<void> {
    await this.clickText('button', 'Add This Box to Active Catalog');
  }
}
