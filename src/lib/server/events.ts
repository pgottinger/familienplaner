import { EventEmitter } from 'node:events';

import type { LiveTopic } from '../live-topics.ts';
import { currentContext } from './db/context.ts';

export type { LiveTopic };

export interface LiveEvent {
	topic: LiveTopic;
	/** Betroffene Liste, falls zutreffend. */
	listId?: string;
	/** Person, die die Änderung ausgelöst hat (damit Clients eigene Echos ignorieren können). */
	personId?: string;
}

// Ein Prozess, ein Bus: die App läuft als einzelner Node-Prozess im Container.
// Die Demo (Issue #222) hat ihren eigenen Bus, damit Meldungen getrennt bleiben.
export function createBus(): EventEmitter {
	const bus = new EventEmitter();
	bus.setMaxListeners(0);
	return bus;
}

const realBus = createBus();
const currentBus = () => currentContext()?.bus ?? realBus;

/** Nach jeder erfolgreichen Änderung aufrufen. */
export function publish(event: LiveEvent): void {
	currentBus().emit('event', event);
}

/** Abonniert alle Ereignisse der laufenden Anfrage (echt oder Demo); gibt eine Abmeldefunktion zurück. */
export function subscribe(listener: (event: LiveEvent) => void): () => void {
	const bus = currentBus();
	bus.on('event', listener);
	return () => bus.off('event', listener);
}
