import { By } from 'selenium-webdriver';
import { BasePage } from './BasePage.js';

export class CatalogPage extends BasePage {
  async openBoxesTab(): Promise<void> {
    await this.clickText('button', 'Carton Fleet');
  }

  async openCarriersTab(): Promise<void> {
    await this.clickText('button', 'Carrier Tariffs');
  }

  async addSku(): Promise<void> {
    await this.clickText('button', 'Add New SKU');
  }

  async toggleBox(boxId: string): Promise<void> {
    await this.click(this.testId(`box-toggle-${boxId}`));
  }

  async boxToggleLabel(boxId: string): Promise<string> {
    return this.textOf(this.testId(`box-toggle-${boxId}`));
  }

  async rowCount(): Promise<number> {
    return (await this.driver.findElements(By.css('tbody tr'))).length;
  }
}
