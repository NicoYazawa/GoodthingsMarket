import { z } from 'zod';

export const I18nTextSchema = z.object({ zh: z.string(), en: z.string() });
export type I18nText = z.infer<typeof I18nTextSchema>;
