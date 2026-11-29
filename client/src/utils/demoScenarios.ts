import { OrderItemInput } from '@boxfit/shared';

export interface DemoScenario {
  id: '7510' | '0042' | '9041' | '3310';
  orderId: string;
  badge: string;
  title: string;
  description: string;
  expected: string;
  items: OrderItemInput[];
}

/** Four fixed orders that each exercise one branch of the mobile terminal. Also encoded as QR codes on /testphone. */
export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: '7510',
    orderId: 'ORD-2026-7510',
    badge: '≥75% full · 3D steps',
    title: 'Tight packing (3D guide)',
    description: 'Yoga kit ×2, USB-C hub ×2 and face cleanser fit snugly, so the 3D step-by-step guide opens straight away.',
    expected: 'BOX-S-CUBE · 82.2% filled',
    items: [
      { productId: 'prod-yoga-kit', quantity: 2 },
      { productId: 'prod-usbc-hub', quantity: 2 },
      { productId: 'prod-face-cleanser', quantity: 1 }
    ]
  },
  {
    id: '0042',
    orderId: 'ORD-2026-0042',
    badge: '51–74% full · Location',
    title: 'Fast pick (shelf location)',
    description: 'BT speaker, linen sheets and two USB-C hubs. The terminal only shows which shelf to take the carton from, plus the item list.',
    expected: 'BOX-M-WIDE · 51.5% filled · Shelf B-2',
    items: [
      { productId: 'prod-bt-speaker', quantity: 1 },
      { productId: 'prod-linen-sheets', quantity: 1 },
      { productId: 'prod-usbc-hub', quantity: 2 }
    ]
  },
  {
    id: '9041',
    orderId: 'ORD-2026-9041',
    badge: '>50% empty · PPWR fail',
    title: 'No good carton: PPWR fail + carton request',
    description: 'Whey protein 2 kg and a yoga kit, nothing fragile. Only a huge carton fits, so most of it is air and money is lost. The worker requests the ideal carton and the parcel counts as a violation in the audit.',
    expected: 'BOX-XL-MINUS · 77.7% empty · about €7.60 lost per parcel · ideal 20×28×30 cm',
    items: [
      { productId: 'prod-whey-protein', quantity: 1 },
      { productId: 'prod-yoga-kit', quantity: 1 }
    ]
  },
  {
    id: '3310',
    orderId: 'ORD-2026-3310',
    badge: '>50% empty · Article 24',
    title: 'Fragile goods: Article 24 exception',
    description: 'Keyboard, smart scale and a ceramic mug. The mug is fragile and needs protective space, so the over-limit packing is allowed and logged as an exception.',
    expected: 'BOX-L-MINUS · 75.5% empty · exception logged',
    items: [
      { productId: 'prod-keyboard-box', quantity: 1 },
      { productId: 'prod-smart-scale', quantity: 1 },
      { productId: 'prod-ceramic-mug', quantity: 1 }
    ]
  }
];

export function scenarioById(id: string | null | undefined): DemoScenario | undefined {
  return DEMO_SCENARIOS.find(s => s.id === id);
}

/** Recognises a scenario from a scanned URL (`scenario=7510`) or a bare order id. */
export function scenarioFromText(text: string): DemoScenario | undefined {
  const fromParam = /[?&]scenario=(\d{4})/.exec(text)?.[1];
  if (fromParam) return scenarioById(fromParam);
  return DEMO_SCENARIOS.find(s => text.includes(s.orderId));
}

export function scenarioUrl(origin: string, scenario: DemoScenario): string {
  const params = new URLSearchParams({ mobile: '1', orderId: scenario.orderId, scenario: scenario.id });
  return `${origin}/?${params.toString()}`;
}
