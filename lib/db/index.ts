import type { AuthRepo, SectionsRepo, HolidaysRepo, BlackoutsRepo, MenusRepo, ChildrenRepo, SlotsRepo, SwapsRepo, NotificationsRepo, SchedulesRepo, ReminderSettingsRepo, ProfilesRepo, TokenRepo } from './contracts';

// In-memory
import { inMemorySections } from './in-memory-sections';
import { inMemoryHolidays } from './in-memory-holidays';
import { inMemoryBlackouts } from './in-memory-blackouts';
import { inMemoryMenus } from './in-memory-menus';
import { inMemoryChildren } from './in-memory-children';
import { inMemorySlots } from './in-memory-slots';
import { inMemorySwaps } from './in-memory-swaps';
import { inMemoryNotifications } from './in-memory-notifications';
import { inMemorySchedules } from './in-memory-schedules';
import { inMemoryProfiles } from './in-memory-profiles';
import { inMemoryServerAuth } from './in-memory-server-auth';
import { inMemoryTokens } from './in-memory-tokens';

// D1 (Cloudflare Workers)
import { createD1Db, getD1Database } from './d1';

export interface Db {
  auth: AuthRepo;
  sections: SectionsRepo;
  holidays: HolidaysRepo;
  blackouts: BlackoutsRepo;
  menus: MenusRepo;
  children: ChildrenRepo;
  slots: SlotsRepo;
  swaps: SwapsRepo;
  notifications: NotificationsRepo;
  schedules: SchedulesRepo;
  profiles: ProfilesRepo;
  reminderSettings: ReminderSettingsRepo;
  tokens: TokenRepo;
}

export function createInMemoryDb(): Db {
  return {
    auth: inMemoryServerAuth,
    sections: inMemorySections,
    holidays: inMemoryHolidays,
    blackouts: inMemoryBlackouts,
    menus: inMemoryMenus,
    children: inMemoryChildren,
    slots: inMemorySlots,
    swaps: inMemorySwaps,
    notifications: inMemoryNotifications,
    schedules: inMemorySchedules,
    profiles: inMemoryProfiles,
    reminderSettings: { get: async () => null } as ReminderSettingsRepo, // stub — in-memory doesn't persist reminder settings
    tokens: inMemoryTokens,
  };
}

export function createDb(): Db {
  const d1 = getD1Database();
  return d1 ? createD1Db(d1) : createInMemoryDb();
}

/** Fresh Db instance per request. Works for both D1 and in-memory modes. */
export function getDb(): Db {
  return createDb();
}

export type UserRole = 'admin' | 'parent';