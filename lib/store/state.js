export function emptyState() {
  return {
    users: [],
    lots: [],
    leads: [],
    jobs: [],
    contractors: [],
    clients: [],
    activity: [],
  };
}

export function pushActivity(draft, entry) {
  draft.activity.push(entry);
  if (draft.activity.length > 500) {
    draft.activity.splice(0, draft.activity.length - 500);
  }
}
