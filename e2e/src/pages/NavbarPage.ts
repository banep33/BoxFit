import { BasePage } from './BasePage.js';

export class NavbarPage extends BasePage {
  async goToPackStation(): Promise<void> {
    await this.click(this.testId('nav-pack'));
  }

  async goToFleetAudit(): Promise<void> {
    await this.click(this.testId('nav-audit'));
  }

  async goToCatalog(): Promise<void> {
    await this.click(this.testId('nav-catalog'));
  }

  async openMobilePicker(): Promise<void> {
    await this.click(this.testId('open-mobile-modal'));
  }

  async resetDemo(): Promise<string> {
    await this.click(this.testId('reset-demo'));
    return this.acceptAlertIfPresent();
  }

  private async acceptAlertIfPresent(): Promise<string> {
    return this.acceptAlert();
  }
}
