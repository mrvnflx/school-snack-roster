import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import type { Db } from "@/lib/db";
import type { SlotWithDetails, ChildWithSection } from "@/lib/db/types";
import type { SlotRowSlot } from "@/lib/slot-utils";

export async function requireUser() {
  const db = getDb();
  const user = await db.auth.getUser();
  if (!user) redirect("/login");
  const profile = await db.profiles.getById(user.id);
  return { db, user, profile };
}

export async function requireAdmin() {
  const { db, user, profile } = await requireUser();
  if (profile?.role !== "admin") redirect("/");
  return { db, user, profile };
}

export function getCurrentYearMonth(): { year: number; month: number } {
	const now = new Date();
	return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function monthLabel(year: number, month: number): string {
	return new Date(year, month - 1, 1).toLocaleString("en-US", { month: "long", year: "numeric" });
}

/** Maps a DB SlotWithDetails to the flat shape expected by SlotRow component. */
export function mapToSlotRowSlot(slot: SlotWithDetails): SlotRowSlot {
  return {
    id: slot.id,
    date: slot.date,
    status: slot.status,
    child_id: slot.childId,
    parent_id: slot.parentId,
    children: slot.childName ? { name: slot.childName } : null,
    menu_items: slot.menuItemName ? { name: slot.menuItemName } : null,
  };
}

/** Minimal slot shape needed to compute the defaulters list. */
export type DefaultersSlot = {
  sectionId: string;
  parentId: string | null;
};

export async function computeDefaulters(
  db: Db,
  sections: { id: string; name: string }[],
  flatSlots: DefaultersSlot[],
  sectionId?: string | null
): Promise<{ parent: string; section: string }[]> {
  // Scope to one environment/section when a sectionId is given.
  const slots = sectionId
    ? flatSlots.filter((slot) => slot.sectionId === sectionId)
    : flatSlots;

  // Build a set of parent+section pairs that have at least one filled slot this month
  const filledBySectionParent = new Set(
    slots
      .filter((slot) => slot.parentId !== null)
      .map((slot) => `${slot.sectionId}:${slot.parentId}`)
  );

  const defaulters: { parent: string; section: string }[] = [];
  const seen = new Set<string>();

  // Get all children-with-section and all profiles
  const childrenWithSection = await db.children.listWithSection();
  const allProfiles = await db.profiles.listAll();

  for (const { child, sectionName, parentId } of childrenWithSection as ChildWithSection[]) {
    if (!sectionName) continue;
    if (sectionId != null && child.sectionId !== sectionId) continue;
    const parent = parentId ? allProfiles.find((p) => p.id === parentId) : undefined;
    if (!parent || parent.role !== "parent") continue;

    const key = `${child.sectionId}:${parent.id}`;
    if (seen.has(key)) continue;
    seen.add(key);

    if (!filledBySectionParent.has(key)) {
      defaulters.push({
        parent: parent.fullName ?? parent.phone ?? parent.id,
        section: sectionName,
      });
    }
  }

  return defaulters;
}
