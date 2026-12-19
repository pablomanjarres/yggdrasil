import type { ReactNode } from 'react';

export type Slots<Name extends string> = Record<Name, () => ReactNode>;
