import { By } from 'selenium-webdriver';
import { BasePage } from './BasePage.js';

export class CatalogPage extends BasePage {
  async openBoxesTab(): Promise<void> {
    await this.click(this.testId('catalog-tab-boxes'));
  }

  async openCarriersTab(): Promise<void> {
    await this.click(this.testId('catalog-tab-carriers'));
  }

  async addSku(): Promise<void> {
    await this.click(this.testId('add-sku'));
  }

  async toggleBox(boxId: string): Promise<void> {
    await this.click(this.testId(`box-toggle-${boxId}`));
  }

  async isBoxActive(boxId: string): Promise<boolean> {
    const toggle = await this.waitVisible(this.testId(`box-toggle-${boxId}`));
    return (await toggle.getAttribute('aria-checked')) === 'true';
  }

  async rowCount(): Promise<number> {
    return (await this.driver.findElements(By.css('[data-testid="catalog-page"] tbody tr'))).length;
  }
}
