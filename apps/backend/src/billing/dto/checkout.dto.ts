import { z } from 'zod';

export const CheckoutDtoSchema = z
  .object({ plan: z.enum(['standard', 'business']) })
  .strict();
export type CheckoutDto = z.infer<typeof CheckoutDtoSchema>;
