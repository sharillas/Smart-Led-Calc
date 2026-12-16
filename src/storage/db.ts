import { createStore } from 'idb-keyval';

/** Store IndexedDB dos projetos (base `smart-led-calc`, store `projects`). */
export const projectStore = createStore('smart-led-calc', 'projects');
