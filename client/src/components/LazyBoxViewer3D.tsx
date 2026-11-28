import React, { ComponentProps, Suspense, lazy } from 'react';
import type { BoxViewer3D as BoxViewer3DImpl } from './BoxViewer3D.js';

// three.js and its helpers are the heaviest part of the bundle, so the viewer loads on demand.
const Viewer = lazy(() => import('./BoxViewer3D.js').then(m => ({ default: m.BoxViewer3D })));

export const BoxViewer3D: React.FC<ComponentProps<typeof BoxViewer3DImpl>> = props => (
  <Suspense
    fallback={<div className="skeleton !bg-bay-3 w-full h-full min-h-[280px] rounded-none" role="status" aria-busy="true" aria-label="Loading 3D view" />}
  >
    <Viewer {...props} />
  </Suspense>
);
