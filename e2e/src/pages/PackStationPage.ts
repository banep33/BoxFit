import { By } from 'selenium-webdriver';
import { BasePage } from './BasePage.js';

export type PresetId = 'preset-electronics' | 'preset-bulky' | 'preset-wellness';

export class PackStationPage extends BasePage {
  readonly canvas = By.css('canvas');

  async waitLoaded(): Promise<void> {
    // The app opens on the Fleet audit tab, so the Pack station is reached through the navigation.
    await this.click(this.testId('nav-pack'));
    await this.waitVisible(this.testId('preset-preset-electronics'));
    await this.waitVisible(this.canvas);
  }

  async selectPreset(id: PresetId): Promise<void> {
    await this.click(this.testId(`preset-${id}`));
  }

  async presetCount(): Promise<number> {
    const els = await this.driver.findElements(By.css('[data-testid^="preset-"]'));
    return els.length;
  }

  async increaseQuantity(productId: string): Promise<void> {
    await this.click(this.testId(`qty-inc-${productId}`));
  }

  async decreaseQuantity(productId: string): Promise<void> {
    await this.click(this.testId(`qty-dec-${productId}`));
  }

  async recalculate(): Promise<void> {
    await this.click(this.testId('recalculate'));
  }

  async clearCart(): Promise<void> {
    await this.click(this.testId('clear-cart'));
  }

  async openAddSkuTab(): Promise<void> {
    await this.click(this.testId('tab-add-sku'));
  }

  async logArticle24Exception(): Promise<void> {
    await this.click(this.testId('ppwr-exception'));
  }

  async addRescueBox(): Promise<void> {
    await this.click(this.testId('ppwr-rescue'));
  }

  private async kpiVerdict(): Promise<string> {
    const badges = await this.driver.findElements(this.testId('kpi-ppwr'));
    return badges.length > 0 ? badges[0].getText() : '';
  }

  async hasPpwrPass(): Promise<boolean> {
    return /compliant/i.test(await this.kpiVerdict());
  }

  async hasPpwrViolation(): Promise<boolean> {
    return /over 50%/i.test(await this.kpiVerdict());
  }

  async hasArticle24Badge(): Promise<boolean> {
    return /exempt/i.test(await this.kpiVerdict());
  }

  async parcelTabs(): Promise<number> {
    return (await this.driver.findElements(By.css('[data-testid^="parcel-tab-"]'))).length;
  }

  async selectParcel(n: number): Promise<void> {
    await this.click(this.testId(`parcel-tab-${n}`));
  }

  async toggleExploded(): Promise<void> {
    await this.click(this.testId('toggle-exploded'));
  }

  async toggleXRay(): Promise<void> {
    await this.click(this.testId('toggle-xray'));
  }

  async resetCamera(): Promise<void> {
    await this.click(this.testId('reset-camera'));
  }

  async canvasSize(): Promise<{ width: number; height: number }> {
    const el = await this.waitVisible(this.canvas);
    // react-three-fiber mounts the canvas at 0x0 and sizes it on its first resize callback, so wait for a real size.
    await this.driver.wait(async () => {
      const { width, height } = await el.getRect();
      return width > 0 && height > 0;
    }, 10000, 'canvas should get a non-zero size');
    const rect = await el.getRect();
    return { width: rect.width, height: rect.height };
  }

  async hasWebGlContext(): Promise<boolean> {
    return (await this.driver.executeScript(
      'const c=document.querySelector("canvas"); return !!c && !!(c.getContext("webgl2")||c.getContext("webgl"));'
    )) as boolean;
  }
}
