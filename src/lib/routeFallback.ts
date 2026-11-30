import { notFound } from 'next/navigation';
import { recordNotFound } from '@/actions/redirectActions';

/** Request-level proxy handles exact HTTP redirect codes before rendering. */
export async function resolveMissingRouteOrNotFound(path: string): Promise<never> {
  await recordNotFound(path);
  notFound();
}
