import { z } from 'zod';

export const AskDtoSchema = z
  .object({ question: z.string().trim().min(1).max(500) })
  .strict();

export type AskDto = z.infer<typeof AskDtoSchema>;
