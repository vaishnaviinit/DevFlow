import { newId } from "./use-board";
import type { ElementData, Elements } from "./types";

// Items with the same groupId are picked, moved and resized together.

// the given items plus everything grouped with them
export const withGroups = (ids: string[], elements: Elements) => {
  const groups = new Set(ids.map((id) => elements[id]?.data.groupId).filter(Boolean));
  if (groups.size === 0) return ids;
  const members = Object.values(elements)
    .filter((e) => !e.deleted && groups.has(e.data.groupId))
    .map((e) => e.id);
  return [...new Set([...ids, ...members])];
};

// copies of grouped items form their own new group
export const newGroups = (items: ElementData[]) => {
  const renamed = new Map<string, string>();
  return items.map((data) => {
    if (!data.groupId) return data;
    if (!renamed.has(data.groupId)) renamed.set(data.groupId, newId());
    return { ...data, groupId: renamed.get(data.groupId) };
  });
};
