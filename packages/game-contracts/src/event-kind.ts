import { z } from 'zod';

export const EventKindSchema = z.enum([
  'treasure',
  'chest',
  'dungeon_entrance',
  'battle',
  'shrine',
]);
export type EventKind = z.infer<typeof EventKindSchema>;
