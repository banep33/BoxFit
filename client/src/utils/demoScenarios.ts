import { OrderItemInput } from '@boxfit/shared';

export interface DemoScenario {
  id: '7510' | '0042' | '9041';
  orderId: string;
  badge: string;
  title: string;
  description: string;
  expected: string;
  items: OrderItemInput[];
}

/** Three fixed orders that each exercise one branch of the mobile terminal. Also encoded as QR codes on /testphone. */
export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: '7510',
    orderId: 'ORD-2026-7510',
    badge: '≥75% full · 3D steps',
    title: 'Tight packing (3D guide)',
    description: 'Yoga kit ×2, USB-C hub ×2 and face cleanser fit snugly, so the worker gets the step-by-step 3D guide.',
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
    title: 'Fast pick (shelf + 1-tap confirm)',
    description: 'BT speaker, linen sheets and two USB-C hubs. The terminal shows the shelf, the item list and a one-tap confirmation.',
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
    badge: '>50% empty · Article 24',
    title: 'Article 24 exception + new box request',
    description: 'Keyboard, smart scale and ceramic mug leave more than half the carton empty. The exception and a procurement request are logged automatically.',
    expected: 'BOX-L · 80.4% empty · Shelf C-1',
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
