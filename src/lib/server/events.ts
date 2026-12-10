import { EventEmitter } from 'node:events';

import type { LiveTopic } from '../live-topics.ts';

export type { LiveTopic };

export interface LiveEvent {
	topic: LiveTopic;
	/** Betroffene Liste, falls zutreffend. */
	listId?: string;
	/** Person, die die Änderung ausgelöst hat (damit Clients eigene Echos ignorieren können). */
	personId?: string;
}

// Ein Prozess, ein Bus: die App läuft als einzelner Node-Prozess im Container.
const bus = new EventEmitter();
bus.setMaxListeners(0);

/** Nach jeder erfolgreichen Änderung aufrufen. */
export function publish(event: LiveEvent): void {
	bus.emit('event', event);
}

/** Abonniert alle Ereignisse; gibt eine Abmeldefunktion zurück. */
export function subscribe(listener: (event: LiveEvent) => void): () => void {
	bus.on('event', listener);
	return () => bus.off('event', listener);
}
