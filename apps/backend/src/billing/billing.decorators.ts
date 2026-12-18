import { SetMetadata } from '@nestjs/common';
import type { Feature } from './plans';

export const REQUIRES_PLAN_KEY = 'billing:requiresPlan';
export const ALLOW_READ_ONLY_KEY = 'billing:allowReadOnly';

/** The route needs a plan that includes this feature (see PlanGuard). */
export const RequiresPlan = (feature: Feature) =>
  SetMetadata(REQUIRES_PLAN_KEY, feature);

/**
 * Writes that stay open when a business is read-only: signing in and out,
 * the account itself, and paying to get back to full access.
 */
export const AllowWhenReadOnly = () => SetMetadata(ALLOW_READ_ONLY_KEY, true);
