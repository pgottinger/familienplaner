/** Bereiche, für die Änderungen live an alle offenen Geräte gemeldet werden. */
export const LIVE_TOPICS = ['todos', 'shopping', 'calendar', 'meals', 'chores'] as const;

export type LiveTopic = (typeof LIVE_TOPICS)[number];
