import { describe, expect, it } from 'vitest';
import { API_URL } from '../src/config.js';
import { useBrowser } from '../src/fixture.js';
import { CatalogPage } from '../src/pages/CatalogPage.js';
import { FleetAuditPage } from '../src/pages/FleetAuditPage.js';
import { NavbarPage } from '../src/pages/NavbarPage.js';
import { PackStationPage } from '../src/pages/PackStationPage.js';

const driver = useBrowser();

describe('E2E-05 batch fleet audit and CSV upload', () => {
  it('should_render_two_charts_when_demo_audit_is_run', async () => {
    const nav = new NavbarPage(driver());
    await nav.open();
    await nav.goToFleetAudit();
    const audit = new FleetAuditPage(driver());
    await audit.runDemoAudit();
    await driver().wait(async () => (await audit.chartCount()) >= 2, 15000);
  });

  it('should_return_to_pack_station_with_order_loaded_when_inspect_3d_clicked', async () => {
    const nav = new NavbarPage(driver());
    await nav.open();
    await nav.goToFleetAudit();
    const audit = new FleetAuditPage(driver());
    await audit.runDemoAudit();
    await audit.inspectFirstOrder();
    const pack = new PackStationPage(driver());
    await pack.waitVisible(pack.canvas);
  });

  it('should_accept_valid_csv_upload_when_columns_match', async () => {
    const nav = new NavbarPage(driver());
    await nav.open();
    await nav.goToFleetAudit();
    const audit = new FleetAuditPage(driver());
    await audit.waitInitialAudit();
    await audit.uploadCsv('order_id,sku,quantity\nE2E-1,WHEY-2KG,1\nE2E-1,SHAMP-1L,1\n');
    await audit.waitVisible(audit.testId('nav-audit'));
    await audit.waitForText('E2E-1');
  });

  it('should_show_error_when_csv_has_no_valid_rows', async () => {
    const nav = new NavbarPage(driver());
    await nav.open();
    await nav.goToFleetAudit();
    const audit = new FleetAuditPage(driver());
    await audit.waitInitialAudit();
    await audit.uploadCsv('order_id,sku,quantity\nX,UNKNOWN,1\n');
    await audit.waitForText('No valid orders');
  });
});

describe('E2E-06 catalog and tariffs', () => {
  it.fails('BUG-TOGGLE-ACTIVE should_toggle_box_active_state_when_toggle_clicked', async () => {
    const res = await fetch(`${API_URL}/api/catalog`);
    const { boxes } = (await res.json()) as { boxes: { id: string }[] };
    const nav = new NavbarPage(driver());
    await nav.open();
    await nav.goToCatalog();
    const catalog = new CatalogPage(driver());
    await catalog.openBoxesTab();
    await catalog.toggleBox(boxes[0].id);
    await driver().wait(async () => (await catalog.boxToggleLabel(boxes[0].id)) === 'DISABLED', 10000);
  });

  it('should_list_carrier_tariffs_when_tab_opened', async () => {
    const nav = new NavbarPage(driver());
    await nav.open();
    await nav.goToCatalog();
    const catalog = new CatalogPage(driver());
    await catalog.openCarriersTab();
    await catalog.waitForText('EU Express');
  });
});
